// Lo que pasa después de mover el stock por un pedido (spec 002): historial, tienda, Meta y avisos.
// Se llama desde acciones del servidor (updateTag solo funciona ahí). Nada de esto puede deshacer la venta.
import "server-only";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { syncMetaCatalogLater } from "./meta-catalog";
import { notifyStock } from "./notify";
import type { StockChange } from "./orders";
import { logMovements } from "./stock";
import { crossedZero, lowStockThreshold, type MovementReason } from "./stock-shared";

export function afterStockChange(changes: StockChange[] | undefined, motivo: MovementReason, ref: string, por: string) {
  if (!changes?.length) return;
  // La tienda y Meta solo cambian si una presentación se agotó o volvió a tener unidades (CA-9).
  if (changes.some((c) => crossedZero(c.saldo - c.delta, c.saldo))) {
    updateTag("catalog");
    syncMetaCatalogLater();
  }
  const threshold = lowStockThreshold();
  const low = changes.filter((c) => c.delta < 0 && c.saldo <= threshold);
  after(async () => {
    await logMovements(changes.map((c) => ({ sku: c.sku, nombre: c.nombre, delta: c.delta, saldo: c.saldo, motivo, ref, por })));
    await notifyStock(low.map((c) => ({ nombre: c.nombre, saldo: c.saldo })));
  });
}

/** "Solo quedan 2 de Khamrah (100 ml · Caja) (pediste 3)." para mostrar al operador o al cliente. */
export const shortageMessage = (f: { nombre: string; pedidas: number; quedan: number }[]) =>
  f.map((x) => (x.quedan ? `Solo quedan ${x.quedan} de ${x.nombre} (se piden ${x.pedidas}).` : `${x.nombre} está agotado.`)).join(" ");
