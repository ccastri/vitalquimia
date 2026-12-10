"use server";

import { getCatalog } from "@/lib/catalog";
import { createOrder, ordersEnabled } from "@/lib/orders";
import { deliveryErrors, normalizePhone, type Delivery, type OrderLine } from "@/lib/orders-shared";
import { findProduct, retailPrice } from "@/lib/products";
import { paymentMethods, site, type PaymentMethodId } from "@/lib/site";

export type PlaceOrderInput = {
  cliente: Delivery;
  pago: PaymentMethodId;
  lineas: { slug: string; variantId: string; qty: number }[];
  /** UUID de este envío: si el navegador reintenta, se devuelve el mismo pedido sin duplicarlo. */
  intento: string;
};

/**
 * - `ok`: guardado; `id` es el número de pedido.
 * - `skipped`: no hay tabla configurada o falló el guardado; el checkout sigue por WhatsApp igual
 *   (no se pierde la venta).
 * - `invalid`: los datos no pasan la validación del servidor.
 */
export type PlaceOrderResult =
  | { status: "ok"; id: string }
  | { status: "skipped" }
  | { status: "invalid"; error: string };

const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Guarda el pedido del checkout. Los precios se toman del catálogo del servidor, nunca del navegador. */
export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  if (!ordersEnabled()) return { status: "skipped" };

  const c = input?.cliente;
  const cliente: Delivery = {
    nombre: text(c?.nombre, 120),
    celular: text(c?.celular, 30),
    departamento: text(c?.departamento, 80),
    ciudad: text(c?.ciudad, 80),
    direccion: text(c?.direccion, 200),
    barrio: text(c?.barrio, 80),
    notas: text(c?.notas, 500),
  };
  if (Object.keys(deliveryErrors(cliente)).length) return { status: "invalid", error: "Revisa los datos de entrega." };
  cliente.celular = normalizePhone(cliente.celular)!;

  const pay = paymentMethods.find((m) => m.id === input?.pago && m.enabled);
  if (!pay) return { status: "invalid", error: "Forma de pago no disponible." };

  const raw = Array.isArray(input?.lineas) ? input.lineas.slice(0, 50) : [];
  const products = await getCatalog();
  const items: OrderLine[] = [];
  for (const l of raw) {
    const qty = Math.floor(Number(l?.qty));
    if (!(qty >= 1 && qty <= 99)) return { status: "invalid", error: "Cantidad no válida." };
    const product = findProduct(products, String(l?.slug ?? ""));
    const variant = product?.variants.find((v) => v.id === l?.variantId);
    if (!product || !variant) {
      return { status: "invalid", error: "Un producto de tu bolsa ya no está disponible. Recarga la página." };
    }
    const precio = retailPrice(variant);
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
  if (!items.length) return { status: "invalid", error: "Tu bolsa está vacía." };

  const subtotal = items.reduce((n, i) => n + i.total, 0);
  try {
    const order = await createOrder(
      { cliente, items, subtotal, envioGratis: subtotal >= site.freeShippingFrom, pago: pay.id },
      String(input?.intento ?? ""),
    );
    return { status: "ok", id: order.id };
  } catch (error) {
    console.error("[pedidos] No se pudo guardar el pedido:", error);
    return { status: "skipped" };
  }
}
