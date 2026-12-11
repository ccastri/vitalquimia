// Ventas reales por campaña: cruza los pedidos de la tienda (con su atribución de último clic) con las
// campañas de Meta. Es la cifra que no depende de lo que Meta modela: pedidos confirmados de verdad.
// Funciones puras (sin AWS ni Meta).
import { SOLD } from "./order-stats";
import type { Order } from "./orders-shared";

export type RealResult = { pedidos: number; vendidos: number; ventas: number };
const EMPTY = (): RealResult => ({ pedidos: 0, vendidos: 0, ventas: 0 });

/** ¿Llegó por Meta? UTM de Facebook/Instagram, id de campaña o clic de anuncio. */
export function fromMeta(o: Order) {
  const a = o.atribucion;
  if (!a) return false;
  return Boolean(a.utm_id || a.fbclid || /^(fb|facebook|ig|instagram|meta|an|messenger)/i.test(a.utm_source ?? ""));
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Agrupa los pedidos que llegaron por Meta por campaña. Se reconoce la campaña por utm_id = id de la
 * campaña (lo más confiable) o por utm_campaign = nombre de la campaña.
 */
export function realByCampaign(orders: Order[], campaigns: { id: string; nombre: string }[]) {
  const byName = new Map(campaigns.map((c) => [norm(c.nombre), c.id]));
  const ids = new Set(campaigns.map((c) => c.id));
  const per = new Map<string, RealResult>();
  const total = EMPTY();
  const sinCampana = EMPTY();
  for (const o of orders) {
    if (!fromMeta(o) || o.estado === "cancelado") continue;
    const a = o.atribucion!;
    const id = a.utm_id && ids.has(a.utm_id) ? a.utm_id : a.utm_campaign ? byName.get(norm(a.utm_campaign)) : undefined;
    const sold = SOLD.includes(o.estado);
    for (const r of [total, id ? (per.get(id) ?? per.set(id, EMPTY()).get(id)!) : sinCampana]) {
      r.pedidos++;
      if (sold) {
        r.vendidos++;
        r.ventas += o.subtotal;
      }
    }
  }
  return { total, sinCampana, porCampana: per };
}
