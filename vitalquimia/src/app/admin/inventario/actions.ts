"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireOperatorInfo } from "@/lib/admin-session";
import { cleanText } from "@/lib/order-input";
import { loadInventory, skuNames } from "@/lib/inventory";
import { syncMetaCatalogLater } from "@/lib/meta-catalog";
import { addUnits, clearControl, isSku, logMovements, setUnits, stockEnabled } from "@/lib/stock";
import { MAX_COUNT_BYTES, readCount } from "@/lib/stock-excel";
import { crossedZero, type MovementReason } from "@/lib/stock-shared";

type Result = { ok: true; saldo: number | null } | { ok: false; error: string };

const MAX_UNITS = 100_000;

async function operator(adminOnly: boolean) {
  const op = await requireOperatorInfo();
  if (adminOnly && op.role !== "admin") throw new Error("Solo un administrador puede hacer este cambio.");
  if (!stockEnabled()) throw new Error("La tabla de pedidos no está configurada.");
  return op.name;
}

/** Refresca la tienda y Meta si la presentación se agotó o volvió a tener unidades (null = sin control = disponible). */
function refreshIfCrossed(antes: number | null, despues: number | null) {
  if (crossedZero(antes ?? 1, despues ?? 1)) {
    updateTag("catalog");
    syncMetaCatalogLater();
  }
}

async function record(sku: string, delta: number, saldo: number | null, motivo: MovementReason, por: string, nota?: string) {
  const name = (await skuNames()).get(sku) ?? sku;
  await logMovements([{ sku, nombre: name, delta, saldo, motivo, por, ...(nota ? { nota } : {}) }]);
}

const fail = (error: unknown): Result => ({ ok: false, error: error instanceof Error ? error.message : String(error) });

/** Entrada de mercancía (cualquier operador): suma unidades a un SKU controlado (CA-10). */
export async function registerEntry(sku: string, cantidad: number, nota: string): Promise<Result> {
  try {
    const por = await operator(false);
    const n = Math.floor(Number(cantidad));
    if (!isSku(sku) || !(n >= 1 && n <= MAX_UNITS)) return { ok: false, error: "Escribe cuántas unidades llegaron (1 o más)." };
    const res = await addUnits(sku, n, por);
    if (res.status === "sin_control") return { ok: false, error: "Esta presentación no tiene control de stock: un administrador debe registrar el primer conteo." };
    if (res.status !== "ok") return { ok: false, error: "No se pudo registrar la entrada." };
    await record(sku, n, res.saldo, "entrada", por, cleanText(nota, 200) || undefined);
    refreshIfCrossed(res.antes, res.saldo);
    revalidatePath("/admin/inventario");
    return { ok: true, saldo: res.saldo };
  } catch (error) {
    return fail(error);
  }
}

/** Ajuste (solo admin): fija las unidades si siguen siendo las que vio (`esperado`; null = sin control) (CA-10). */
export async function adjustUnits(sku: string, unidades: number, esperado: number | null, nota: string): Promise<Result> {
  try {
    const por = await operator(true);
    const n = Math.floor(Number(unidades));
    if (!isSku(sku) || !(n >= 0 && n <= MAX_UNITS)) return { ok: false, error: "Escribe un número de unidades de 0 en adelante." };
    const res = await setUnits(sku, n, esperado, por);
    if (res.status === "conflict") {
      return { ok: false, error: `Las unidades cambiaron mientras tanto (ahora ${res.actual ?? "sin control"}). Recarga y vuelve a intentarlo.` };
    }
    if (res.status !== "ok") return { ok: false, error: "No se pudo ajustar." };
    const texto = cleanText(nota, 200) || (esperado === null ? "Empieza el control de stock" : "");
    await record(sku, n - (esperado ?? 0), n, "ajuste", por, texto || undefined);
    refreshIfCrossed(esperado, n);
    revalidatePath("/admin/inventario");
    return { ok: true, saldo: n };
  } catch (error) {
    return fail(error);
  }
}

/** Deja una presentación sin control (solo admin): se vende sin límite, como antes del stock. */
export async function stopControl(sku: string, esperado: number): Promise<Result> {
  try {
    const por = await operator(true);
    if (!isSku(sku)) return { ok: false, error: "Datos no válidos." };
    const res = await clearControl(sku, Number(esperado), por);
    if (res.status === "conflict") return { ok: false, error: "Las unidades cambiaron mientras tanto. Recarga y vuelve a intentarlo." };
    if (res.status !== "ok") return { ok: false, error: "No se pudo quitar el control." };
    await record(sku, 0, null, "sin_control", por, `Tenía ${esperado} unidades`);
    refreshIfCrossed(esperado, null);
    revalidatePath("/admin/inventario");
    return { ok: true, saldo: null };
  } catch (error) {
    return fail(error);
  }
}

export type CountChange = { sku: string; nombre: string; antes: number | null; despues: number };
export type CountPreview = { ok: true; cambios: CountChange[]; iguales: number; errores: string[] } | { ok: false; error: string };

/** Lee el Excel de conteo y muestra las diferencias, sin guardar nada (CA-11). */
export async function previewCount(form: FormData): Promise<CountPreview> {
  try {
    await operator(true);
    const file = form.get("archivo");
    if (!(file instanceof File) || !file.size) return { ok: false, error: "Elige el archivo de Excel." };
    if (file.size > MAX_COUNT_BYTES) return { ok: false, error: "El archivo pesa más de 900 KB." };
    if (!/\.xlsx$/i.test(file.name)) return { ok: false, error: "Sube un archivo .xlsx (Excel)." };
    const parsed = await readCount(await file.arrayBuffer());
    if ("error" in parsed) return { ok: false, error: parsed.error };
    const { rows } = await loadInventory();
    const bySku = new Map(rows.map((r) => [r.sku, r]));
    const errores = [...parsed.errors];
    const cambios: CountChange[] = [];
    let iguales = 0;
    for (const l of parsed.lines) {
      const r = bySku.get(l.sku);
      if (!r) {
        errores.push(`Fila ${l.fila}: el sku ${l.sku} no existe en el catálogo.`);
        continue;
      }
      if (r.unidades === l.unidades) iguales++;
      else cambios.push({ sku: l.sku, nombre: `${r.nombre} (${r.presentacion})`, antes: r.unidades, despues: l.unidades });
    }
    return { ok: true, cambios, iguales, errores };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Aplica los cambios de la vista previa. Cada fila se guarda solo si las unidades siguen siendo las de la vista
 * previa: si una venta las cambió en medio, esa fila no se aplica y se informa.
 */
export async function applyCount(cambios: CountChange[]): Promise<{ ok: true; aplicados: number; conflictos: string[] } | { ok: false; error: string }> {
  try {
    const por = await operator(true);
    if (!Array.isArray(cambios) || cambios.length > 2000) return { ok: false, error: "Datos no válidos." };
    const names = await skuNames();
    let aplicados = 0;
    const conflictos: string[] = [];
    const movs: Parameters<typeof logMovements>[0] = [];
    let crossed = false;
    for (const c of cambios) {
      const n = Math.floor(Number(c.despues));
      if (!isSku(c.sku) || !(n >= 0 && n <= MAX_UNITS) || !names.has(c.sku)) {
        conflictos.push(`${c.sku}: datos no válidos.`);
        continue;
      }
      const antes = c.antes === null ? null : Number(c.antes);
      const res = await setUnits(c.sku, n, antes, por);
      if (res.status !== "ok") {
        conflictos.push(`${names.get(c.sku)}: cambió mientras tanto (ahora ${res.status === "conflict" ? (res.actual ?? "sin control") : "?"}); no se aplicó.`);
        continue;
      }
      aplicados++;
      crossed ||= crossedZero(antes ?? 1, n);
      movs.push({ sku: c.sku, nombre: names.get(c.sku)!, delta: n - (antes ?? 0), saldo: n, motivo: "conteo", por, ...(antes === null ? { nota: "Empieza el control de stock" } : {}) });
    }
    await logMovements(movs);
    if (crossed) {
      updateTag("catalog");
      syncMetaCatalogLater();
    }
    revalidatePath("/admin/inventario");
    return { ok: true, aplicados, conflictos };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
