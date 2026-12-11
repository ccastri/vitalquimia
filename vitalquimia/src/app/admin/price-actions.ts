"use server";

import { updateTag } from "next/cache";
import { syncMetaCatalogLater } from "@/lib/meta-catalog";
import { requireOperatorInfo } from "@/lib/admin-session";
import { logCatalogChange, rowLabel } from "@/lib/catalog-log";
import { MAX_IMPORT_BYTES } from "@/lib/catalog-excel";
import { rowKey, type CatalogRow, type PriceSuggestion, type StoredCatalog } from "@/lib/catalog-rows";
import { matchSuggestions, readSuggestionFile } from "@/lib/price-suggestions";
import { CatalogConflictError, readCatalog, s3Enabled, writeCatalog } from "@/lib/s3";
import { formatPrice } from "@/lib/site";

export type SuggestionsLoaded =
  | { ok: true; sugeridas: number; iguales: number; sinSugerencia: string[]; noEnCatalogo: number; dudosos: { fila: number; nombre: string; valor: string }[] }
  | { ok: false; error: string };

export type SuggestionsDecided = { ok: true; hechas: number } | { ok: false; error: string };

const ADMIN_ONLY = "Solo un administrador puede revisar precios.";

/**
 * Lee el catálogo, aplica `change` y lo guarda. Si otra persona guardó en medio (etag), lo intenta de
 * nuevo con el catálogo nuevo: así nunca se pisa un cambio ajeno.
 */
async function updateCatalog<T>(
  change: (data: StoredCatalog) => { data: StoredCatalog; result: T } | { error: string },
): Promise<{ data: StoredCatalog; result: T } | { error: string }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readCatalog();
    if (!current) return { error: "El catálogo aún no existe en S3." };
    const out = change(current.data);
    if ("error" in out) return out;
    try {
      await writeCatalog(out.data, current.etag);
      return out;
    } catch (error) {
      if (!(error instanceof CatalogConflictError)) throw error;
    }
  }
  return { error: "Otra persona está guardando cambios. Intenta de nuevo en unos segundos." };
}

async function admin() {
  const op = await requireOperatorInfo();
  if (op.role !== "admin") return { error: ADMIN_ONLY } as const;
  if (!s3Enabled()) return { error: "S3 no está configurado." } as const;
  return { name: op.name } as const;
}

/**
 * Carga la lista de precios sugeridos y la cruza con el catálogo. Solo guarda sugerencias: los
 * precios de la tienda no cambian hasta que se aprueban. Reemplaza las sugerencias anteriores.
 */
export async function loadSuggestions(form: FormData): Promise<SuggestionsLoaded> {
  const op = await admin();
  if ("error" in op) return { ok: false, error: op.error! };
  const file = form.get("archivo");
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Elige el archivo de Excel." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "El archivo pesa más de 900 KB." };
  if (!/\.xlsx$/i.test(file.name)) return { ok: false, error: "Sube un archivo .xlsx (Excel)." };

  const read = await readSuggestionFile(await file.arrayBuffer());
  if ("error" in read) return { ok: false, error: read.error };
  const archivo = file.name.slice(0, 120);
  const now = new Date().toISOString();

  const out = await updateCatalog((data) => {
    const m = matchSuggestions(data.rows, read.items);
    const byKey = new Map(data.rows.map((r) => [rowKey(r), r]));
    const sugeridos: Record<string, PriceSuggestion> = {};
    let iguales = 0;
    for (const [key, s] of m.matched) {
      if (byKey.get(key)?.precio === String(s.precio)) iguales++;
      else sugeridos[key] = { precio: s.precio, nombreLista: s.nombreLista, archivo, cargado: now, por: op.name };
    }
    return {
      data: { ...data, sugeridos },
      result: {
        sugeridas: Object.keys(sugeridos).length,
        iguales,
        sinSugerencia: m.sinSugerencia.map(rowLabel),
        noEnCatalogo: m.noEnCatalogo,
      },
    };
  });
  if ("error" in out) return { ok: false, error: out.error };
  await logCatalogChange(op.name, `Precios sugeridos cargados desde ${archivo}`, [
    `${out.result.sugeridas} por revisar · ${out.result.iguales} ya tenían ese precio · ${out.result.sinSugerencia.length} sin sugerencia`,
  ]);
  return { ok: true, ...out.result, dudosos: read.dudosos };
}

/** Aprueba sugerencias: el precio sugerido pasa a ser el precio de la tienda. Queda en el historial. */
export async function approveSuggestions(keys: string[]): Promise<SuggestionsDecided> {
  return decide(keys, "aprobar");
}

/** Descarta sugerencias: el precio de la tienda queda igual. */
export async function discardSuggestions(keys: string[]): Promise<SuggestionsDecided> {
  return decide(keys, "descartar");
}

async function decide(keys: string[], what: "aprobar" | "descartar"): Promise<SuggestionsDecided> {
  const op = await admin();
  if ("error" in op) return { ok: false, error: op.error! };
  const wanted = new Set((Array.isArray(keys) ? keys : []).map(String).slice(0, 2000));
  if (!wanted.size) return { ok: false, error: "No elegiste ninguna sugerencia." };
  const now = new Date().toISOString();

  const out = await updateCatalog<string[]>((data) => {
    const sugeridos = { ...(data.sugeridos ?? {}) };
    const detalle: string[] = [];
    const rows = data.rows.map((r): CatalogRow => {
      const key = rowKey(r);
      const s = sugeridos[key];
      if (!wanted.has(key) || !s) return r;
      delete sugeridos[key];
      if (what === "descartar") {
        detalle.push(`${rowLabel(r)} — sugerido ${formatPrice(s.precio)} descartado`);
        return r;
      }
      detalle.push(`${rowLabel(r)} — Precio: ${formatPrice(Number(r.precio))} → ${formatPrice(s.precio)}`);
      return { ...r, precio: String(s.precio), actualizado_por: op.name, actualizado: now };
    });
    if (!detalle.length) return { error: "Esas sugerencias ya no están: recarga la página." };
    const next: StoredCatalog = { ...data, sugeridos, ...(what === "aprobar" ? { rows, updatedAt: now, updatedBy: op.name } : {}) };
    return { data: next, result: detalle };
  });
  if ("error" in out) return { ok: false, error: out.error };
  if (what === "aprobar") {
    updateTag("catalog");
    syncMetaCatalogLater();
  }
  await logCatalogChange(
    op.name,
    what === "aprobar" ? `Precios sugeridos aprobados: ${out.result.length}` : `Precios sugeridos descartados: ${out.result.length}`,
    out.result,
  );
  return { ok: true, hechas: out.result.length };
}
