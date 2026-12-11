// Reglas del stock que comparten el servidor y el panel: funciones puras, con pruebas en stock-shared.test.ts.
// Spec: specs/002-stock-por-unidades. Decisión: docs/arquitectura/decisiones/0007-stock-en-dynamodb.md.
import type { OrderLine, OrderState } from "./orders-shared";

/** Unidades desde las que una presentación se considera en stock bajo (STOCK_BAJO, por defecto 3). */
export const lowStockThreshold = (env: string | undefined = process.env.STOCK_BAJO) => {
  const n = Math.floor(Number(env));
  return Number.isFinite(n) && n >= 0 ? n : 3;
};

/** Estados que son venta: el stock está descontado mientras el pedido esté en uno de ellos (ADR 0003). */
export const STOCK_HELD: readonly OrderState[] = ["confirmado", "enviado", "entregado"];

export type StockUnit = { sku: string; cantidad: number };

export type MovementReason = "venta" | "devolucion" | "edicion" | "entrada" | "ajuste" | "conteo" | "sin_control";

export const REASON_LABEL: Record<MovementReason, string> = {
  venta: "Venta",
  devolucion: "Devolución",
  edicion: "Edición de pedido",
  entrada: "Entrada de mercancía",
  ajuste: "Ajuste",
  conteo: "Conteo",
  sin_control: "Sin control",
};

export type Movement = {
  creado: string;
  sku: string;
  nombre: string;
  /** Cambio de unidades (+ entra, − sale). */
  delta: number;
  /** Unidades después del movimiento (null si quedó sin control). */
  saldo: number | null;
  motivo: MovementReason;
  /** Número de pedido, si viene de uno. */
  ref?: string;
  nota?: string;
  por: string;
};

/** Faltante al confirmar o editar: cuántas se piden y cuántas hay. */
export type Shortage = { sku: string; nombre: string; pedidas: number; quedan: number };

export const skuOf = (slug: string, variantId: string) => `${slug}/${variantId}`;

/** Unidades por SKU de las líneas de un pedido (suma líneas repetidas). */
export function orderUnits(items: Pick<OrderLine, "slug" | "varianteId" | "cantidad">[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of items) {
    const sku = skuOf(i.slug, i.varianteId);
    out.set(sku, (out.get(sku) ?? 0) + i.cantidad);
  }
  return out;
}

/**
 * Qué hace el stock en un cambio de estado:
 * - "descontar": pasa de un estado sin venta a uno con venta y el pedido no tiene stock descontado.
 * - "devolver": pasa de venta a no venta y el pedido tiene stock descontado.
 * - null: nada (entre estados de venta, entre estados sin venta, o pedidos de antes del stock).
 */
export function stockTransition(previo: OrderState, estado: OrderState, yaDescontado: boolean): "descontar" | "devolver" | null {
  const antes = STOCK_HELD.includes(previo);
  const despues = STOCK_HELD.includes(estado);
  if (!antes && despues && !yaDescontado) return "descontar";
  if (antes && !despues && yaDescontado) return "devolver";
  return null;
}

/**
 * Diferencia al editar un pedido con stock descontado: lo que hay que descontar (negativo) o devolver
 * (positivo) por SKU, y lo que queda descontado después. Solo cuenta SKU controlados (`tracked`) más los
 * que el pedido ya tenía descontados (si dejaron de estar controlados, no se devuelven).
 */
export function diffUnits(held: StockUnit[], next: Map<string, number>, tracked: Set<string>) {
  const before = new Map(held.map((h) => [h.sku, h.cantidad]));
  const changes: { sku: string; delta: number }[] = [];
  const after: StockUnit[] = [];
  const skus = new Set([...before.keys(), ...next.keys()]);
  for (const sku of skus) {
    const was = before.get(sku) ?? 0;
    const now = tracked.has(sku) ? (next.get(sku) ?? 0) : 0;
    if (now > 0) after.push({ sku, cantidad: now });
    if (tracked.has(sku) && now !== was) changes.push({ sku, delta: was - now });
  }
  return { changes, after };
}

export type StockLevel = "sin_control" | "agotado" | "bajo" | "disponible";

export function stockLevel(unidades: number | null | undefined, threshold = lowStockThreshold()): StockLevel {
  if (unidades === null || unidades === undefined) return "sin_control";
  if (unidades <= 0) return "agotado";
  if (unidades <= threshold) return "bajo";
  return "disponible";
}

/** Estado con icono + palabra (nunca solo color). */
export const LEVEL_LABEL: Record<StockLevel, { icon: string; word: string }> = {
  disponible: { icon: "✓", word: "Disponible" },
  bajo: { icon: "⚠", word: "Bajo" },
  agotado: { icon: "✕", word: "Agotado" },
  sin_control: { icon: "—", word: "Sin control" },
};

/**
 * Lee una celda de conteo: vacío → null (no cambia nada); entero ≥ 0 → número; lo demás → error.
 * Acepta "12", "12.0" (Excel) y "1.200" (miles).
 */
export function parseCount(raw: unknown): { value: number | null } | { error: string } {
  if (raw === null || raw === undefined) return { value: null };
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw >= 0 && raw <= 100000 ? { value: raw } : { error: "debe ser un número entero de 0 en adelante" };
  }
  const s = String(raw).trim();
  if (!s) return { value: null };
  const clean = s.replace(/\.0+$/, "").replace(/[.\s]/g, "");
  if (!/^\d{1,6}$/.test(clean)) return { error: `«${s.slice(0, 20)}» no es un número entero de 0 en adelante` };
  const n = Number(clean);
  return n <= 100000 ? { value: n } : { error: "más de 100.000 unidades: revisa el dato" };
}

/** ¿Cruzó el cero? (para refrescar la tienda y Meta solo cuando cambia la disponibilidad). */
export const crossedZero = (before: number, after: number) => (before > 0) !== (after > 0);
