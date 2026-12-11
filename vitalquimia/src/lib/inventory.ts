// Vista de inventario de /admin/inventario (spec 002, CA-14): cada presentación del catálogo con sus unidades,
// lo que está en pedidos por confirmar y lo disponible; más los SKU con stock que ya no existen en el catálogo.
import "server-only";
import { getCatalog } from "./catalog";
import { rowSku, variantIdentity } from "./catalog-rows";
import { listOrdersPage, ordersEnabled } from "./orders";
import { readCatalog, s3Enabled } from "./s3";
import { listStock, type StockRecord } from "./stock";
import { orderUnits } from "./stock-shared";

export type InventoryRow = {
  sku: string;
  nombre: string;
  presentacion: string;
  casa: string;
  visible: boolean;
  /** Marca manual «Agotado» del catálogo (independiente de las unidades). */
  agotadoManual: boolean;
  unidades: number | null;
  porConfirmar: number;
  actualizado?: string;
  actualizadoPor?: string;
};

/** Presentaciones del catálogo (también las ocultas), una por SKU. */
export async function catalogEntries(): Promise<Omit<InventoryRow, "unidades" | "porConfirmar">[]> {
  const out = new Map<string, Omit<InventoryRow, "unidades" | "porConfirmar">>();
  const stored = s3Enabled() ? await readCatalog() : null;
  if (stored) {
    for (const r of stored.data.rows) {
      if (!r.nombre.trim()) continue;
      const sku = rowSku(r);
      if (out.has(sku)) continue;
      out.set(sku, {
        sku,
        nombre: r.nombre.trim(),
        presentacion: variantIdentity(r).label,
        casa: r.casa.trim(),
        visible: /^(si|sí|yes|x|1|true)$/i.test(r.activo.trim()),
        agotadoManual: /^(si|sí|yes|x|1|true)$/i.test((r.agotado ?? "").trim()),
      });
    }
  } else {
    for (const p of await getCatalog()) {
      for (const v of p.variants) {
        const sku = `${p.slug}/${v.id}`;
        out.set(sku, { sku, nombre: p.name, presentacion: v.label, casa: p.house, visible: true, agotadoManual: Boolean(v.soldOut) });
      }
    }
  }
  return [...out.values()].sort((a, b) => a.nombre.localeCompare(b.nombre) || a.presentacion.localeCompare(b.presentacion));
}

/** Unidades en pedidos «Por confirmar» (no descontadas todavía), por SKU. */
async function pendingUnits(): Promise<Map<string, number>> {
  if (!ordersEnabled()) return new Map();
  const { orders } = await listOrdersPage(300);
  return orderUnits(orders.filter((o) => o.estado === "nuevo").flatMap((o) => o.items));
}

export async function loadInventory(): Promise<{ rows: InventoryRow[]; orphans: StockRecord[] }> {
  const [entries, stock, pending] = await Promise.all([catalogEntries(), listStock(), pendingUnits()]);
  const rows = entries.map((e) => {
    const s = stock.get(e.sku);
    return { ...e, unidades: s?.unidades ?? null, porConfirmar: pending.get(e.sku) ?? 0, actualizado: s?.actualizado, actualizadoPor: s?.actualizadoPor };
  });
  const known = new Set(entries.map((e) => e.sku));
  const orphans = [...stock.values()].filter((s) => !known.has(s.sku) && s.unidades !== null);
  return { rows, orphans };
}

/** Nombre legible de un SKU para movimientos: «Khamrah (100 ml · Caja)». */
export async function skuNames(): Promise<Map<string, string>> {
  return new Map((await catalogEntries()).map((e) => [e.sku, `${e.nombre} (${e.presentacion})`]));
}
