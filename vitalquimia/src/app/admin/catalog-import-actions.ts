"use server";

import { updateTag } from "next/cache";
import { syncMetaCatalogLater } from "@/lib/meta-catalog";
import { requireOperatorInfo } from "@/lib/admin-session";
import { logCatalogChange } from "@/lib/catalog-log";
import { MAX_IMPORT_BYTES, excelToRows, planImport, type ImportPlan } from "@/lib/catalog-excel";
import type { CatalogRow } from "@/lib/catalog-rows";
import { CatalogConflictError, readCatalog, s3Enabled, writeCatalog } from "@/lib/s3";

export type ImportPreview =
  | { ok: true; plan: Omit<ImportPlan, "result">; etag: string }
  | { ok: false; error: string };

export type ImportApplied = { ok: true; rows: CatalogRow[]; nuevas: number; cambios: number } | { ok: false; error: string; stale?: boolean };

async function prepare(form: FormData) {
  const op = await requireOperatorInfo();
  if (op.role !== "admin") return { error: "Solo un administrador puede cambiar el catálogo." } as const;
  if (!s3Enabled()) return { error: "S3 no está configurado." } as const;
  const file = form.get("archivo");
  if (!(file instanceof File) || !file.size) return { error: "Elige el archivo de Excel." } as const;
  if (file.size > MAX_IMPORT_BYTES) return { error: "El archivo pesa más de 900 KB: quita imágenes o formatos pegados y vuelve a guardarlo." } as const;
  if (!/\.xlsx$/i.test(file.name)) return { error: "Sube un archivo .xlsx (Excel). Si lo tienes en CSV, ábrelo y guárdalo como Excel." } as const;

  const parsed = await excelToRows(await file.arrayBuffer());
  if ("error" in parsed) return { error: parsed.error } as const;
  const current = await readCatalog();
  if (!current) return { error: "El catálogo aún no existe en S3." } as const;
  const plan = planImport(current.data.rows, parsed.rows, op.name);
  return { op: op.name, plan, current } as const;
}

/** Lee el Excel y muestra qué cambiaría, sin guardar nada. */
export async function previewCatalogImport(form: FormData): Promise<ImportPreview> {
  const p = await prepare(form);
  if ("error" in p) return { ok: false, error: p.error! };
  const { result: _result, ...plan } = p.plan;
  void _result;
  return { ok: true, plan, etag: p.current.etag };
}

/**
 * Aplica el mismo archivo de la vista previa. Se vuelve a leer y validar todo en el servidor; si el
 * catálogo cambió desde la vista previa (`etag`), no se aplica y se pide revisar de nuevo.
 */
export async function applyCatalogImport(form: FormData): Promise<ImportApplied> {
  const p = await prepare(form);
  if ("error" in p) return { ok: false, error: p.error! };
  const { op, plan, current } = p;
  if (current.etag !== String(form.get("etag") ?? "")) {
    return { ok: false, stale: true, error: "Alguien cambió el catálogo después de la vista previa. Revisa de nuevo antes de aplicar." };
  }
  if (plan.errores.length) return { ok: false, error: "El archivo tiene errores: corrígelos y vuelve a cargarlo." };
  if (!plan.nuevas.length && !plan.cambios.length) return { ok: false, error: "El archivo no trae cambios." };

  try {
    await writeCatalog({ ...current.data, rows: plan.result, updatedAt: new Date().toISOString(), updatedBy: op }, current.etag);
  } catch (error) {
    if (error instanceof CatalogConflictError) {
      return { ok: false, stale: true, error: "Alguien guardó un cambio en este momento. Revisa de nuevo antes de aplicar." };
    }
    throw error;
  }
  updateTag("catalog");
  syncMetaCatalogLater();
  await logCatalogChange(op, `Carga desde Excel: ${plan.nuevas.length} nuevas, ${plan.cambios.length} con cambios`, [
    ...plan.nuevas.map((n) => `+ ${n.label}`),
    ...plan.cambios.map((c) => `${c.label} — ${c.detalle.join("; ")}`),
  ]);
  return { ok: true, rows: plan.result, nuevas: plan.nuevas.length, cambios: plan.cambios.length };
}
