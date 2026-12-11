// Validación y armado de un pedido a partir de lo que llega del navegador. La usan el checkout
// (cliente) y el registro manual de /admin/pedidos (operador): mismas reglas, precios del catálogo.
import "server-only";
import { getCatalog } from "./catalog";
import { deliveryErrors, normalizePhone, type Delivery, type Order, type OrderLine } from "./orders-shared";
import { findProduct, retailPrice } from "./products";
import { paymentMethods, site } from "./site";
import { getStock, stockEnabled } from "./stock";
import { skuOf, type StockUnit } from "./stock-shared";

export type OrderInput = {
  cliente: Delivery;
  pago: string;
  lineas: { slug: string; variantId: string; qty: number }[];
};

export type OrderData = Pick<Order, "cliente" | "items" | "subtotal" | "envioGratis" | "pago">;

export const cleanText = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Devuelve los datos del pedido listos para guardar, o un mensaje de error para mostrar. */
export async function buildOrderData(
  input: OrderInput,
  /** Al editar: productos que el pedido ya tenía; se pueden conservar aunque ahora estén agotados. */
  keep: Pick<OrderLine, "slug" | "varianteId">[] = [],
  /** Al editar un pedido confirmado: unidades que ya descontó (cuentan como disponibles para él). */
  held: StockUnit[] = [],
): Promise<OrderData | { error: string }> {
  const c = input?.cliente;
  const cliente: Delivery = {
    nombre: cleanText(c?.nombre, 120),
    celular: cleanText(c?.celular, 30),
    departamento: cleanText(c?.departamento, 80),
    ciudad: cleanText(c?.ciudad, 80),
    direccion: cleanText(c?.direccion, 200),
    barrio: cleanText(c?.barrio, 80),
    notas: cleanText(c?.notas, 500),
  };
  if (Object.keys(deliveryErrors(cliente)).length) return { error: "Revisa los datos de entrega." };
  cliente.celular = normalizePhone(cliente.celular)!;

  const pay = paymentMethods.find((m) => m.id === input?.pago && m.enabled);
  if (!pay) return { error: "Forma de pago no disponible." };

  const raw = Array.isArray(input?.lineas) ? input.lineas.slice(0, 50) : [];
  const products = await getCatalog();
  const items: OrderLine[] = [];
  for (const l of raw) {
    const qty = Math.floor(Number(l?.qty));
    if (!(qty >= 1 && qty <= 99)) return { error: "Cantidad no válida." };
    const product = findProduct(products, String(l?.slug ?? ""));
    const variant = product?.variants.find((v) => v.id === l?.variantId);
    if (!product || !variant) return { error: "Un producto ya no está disponible. Recarga la página." };
    const had = keep.some((k) => k.slug === product.slug && k.varianteId === variant.id);
    if (variant.soldOut && !had) return { error: `${product.name} (${variant.label}) está agotado.` };
    const precio = retailPrice(variant);
    const existing = items.find((i) => i.slug === product.slug && i.varianteId === variant.id);
    if (existing) {
      existing.cantidad = Math.min(99, existing.cantidad + qty);
      existing.total = existing.precio * existing.cantidad;
      continue;
    }
    items.push({
      slug: product.slug,
      varianteId: variant.id,
      nombre: product.name,
      variante: variant.label,
      cantidad: qty,
      precio,
      total: precio * qty,
    });
  }
  if (!items.length) return { error: "El pedido no tiene productos." };

  // Stock (spec 002, CA-8): no se puede pedir más de lo que hay en los SKU controlados. Si la lectura falla,
  // el pedido sigue (al confirmar se vuelve a comprobar dentro de la transacción).
  if (stockEnabled()) {
    let stock = new Map<string, number>();
    try {
      stock = await getStock(items.map((i) => skuOf(i.slug, i.varianteId)));
    } catch (error) {
      console.error("[stock] No se pudo leer el stock al validar el pedido:", error);
    }
    const mine = new Map(held.map((h) => [h.sku, h.cantidad]));
    for (const i of items) {
      const sku = skuOf(i.slug, i.varianteId);
      const n = stock.get(sku);
      if (n === undefined) continue;
      const available = Math.max(0, n) + (mine.get(sku) ?? 0);
      if (i.cantidad > available) {
        return {
          error: available
            ? `Solo quedan ${available} de ${i.nombre} (${i.variante}).`
            : `${i.nombre} (${i.variante}) está agotado.`,
        };
      }
    }
  }

  const subtotal = items.reduce((n, i) => n + i.total, 0);
  return { cliente, items, subtotal, envioGratis: subtotal >= site.freeShippingFrom, pago: pay.id };
}
