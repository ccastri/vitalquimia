// Números del negocio a partir de los pedidos de un período. Funciones puras (sin AWS) para poder
// probarlas y usarlas en el servidor.
import type { Order, OrderState } from "./orders-shared";

/** Pedidos que sí fueron venta: la tienda los confirmó (o ya salieron / se entregaron). */
export const SOLD: readonly OrderState[] = ["confirmado", "enviado", "entregado"];

export type Stats = {
  recibidos: number;
  vendidos: number;
  ventas: number;
  ticket: number;
  /** % de pedidos recibidos que terminaron en venta (sin contar los que siguen por confirmar). */
  conversion: number | null;
  cancelados: number;
  sinRespuesta: number;
  porConfirmar: number;
  /** Horas promedio entre que llega el pedido y se confirma (mediana, para que un caso raro no la dispare). */
  horasConfirmar: number | null;
  origen: { web: number; manual: number };
  top: { nombre: string; unidades: number; ventas: number }[];
  porDia: { dia: string; recibidos: number; ventas: number }[];
};

const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" });

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function computeStats(orders: Order[], from: Date, to: Date): Stats {
  const inRange = orders.filter((o) => {
    const t = new Date(o.creado).getTime();
    return t >= from.getTime() && t < to.getTime();
  });
  const sold = inRange.filter((o) => SOLD.includes(o.estado));
  const ventas = sold.reduce((n, o) => n + o.subtotal, 0);
  const count = (s: OrderState) => inRange.filter((o) => o.estado === s).length;
  const closed = inRange.length - count("nuevo");

  const waits = inRange.flatMap((o) => {
    const confirmed = o.historial?.find((e) => e.estado === "confirmado");
    return confirmed ? [(new Date(confirmed.en).getTime() - new Date(o.creado).getTime()) / 3_600_000] : [];
  });

  const products = new Map<string, { nombre: string; unidades: number; ventas: number }>();
  for (const o of sold)
    for (const i of o.items) {
      const p = products.get(i.slug) ?? { nombre: i.nombre, unidades: 0, ventas: 0 };
      p.unidades += i.cantidad;
      p.ventas += i.total;
      products.set(i.slug, p);
    }

  const days = new Map<string, { recibidos: number; ventas: number }>();
  for (let t = from.getTime(); t < to.getTime(); t += 86_400_000) days.set(day.format(new Date(t)), { recibidos: 0, ventas: 0 });
  for (const o of inRange) {
    const d = days.get(day.format(new Date(o.creado)));
    if (!d) continue;
    d.recibidos++;
    if (SOLD.includes(o.estado)) d.ventas += o.subtotal;
  }

  return {
    recibidos: inRange.length,
    vendidos: sold.length,
    ventas,
    ticket: sold.length ? Math.round(ventas / sold.length) : 0,
    conversion: closed ? Math.round((sold.length / closed) * 100) : null,
    cancelados: count("cancelado"),
    sinRespuesta: count("sin_respuesta"),
    porConfirmar: count("nuevo"),
    horasConfirmar: median(waits),
    origen: {
      web: inRange.filter((o) => (o.origen ?? "web") === "web").length,
      manual: inRange.filter((o) => o.origen === "manual").length,
    },
    top: [...products.values()].sort((a, b) => b.unidades - a.unidades || b.ventas - a.ventas).slice(0, 8),
    porDia: [...days].map(([dia, v]) => ({ dia, ...v })),
  };
}
