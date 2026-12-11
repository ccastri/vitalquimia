"use server";

import { after } from "next/server";
import { readAttribution } from "@/lib/attribution";
import { sendCheckoutEvent } from "@/lib/meta-capi";
import { notifyNewOrder } from "@/lib/notify";
import { buildOrderData, type OrderInput } from "@/lib/order-input";
import { createOrder, ordersEnabled } from "@/lib/orders";
import type { PaymentMethodId } from "@/lib/site";

export type PlaceOrderInput = OrderInput & {
  pago: PaymentMethodId;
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

/** Guarda el pedido del checkout. Los precios se toman del catálogo del servidor, nunca del navegador. */
export async function placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  if (!ordersEnabled()) return { status: "skipped" };

  const data = await buildOrderData(input);
  if ("error" in data) {
    const error = data.error.startsWith("Un producto")
      ? "Un producto de tu bolsa ya no está disponible. Recarga la página."
      : data.error.endsWith("está agotado.")
        ? `${data.error} Quítalo de tu bolsa o pregúntanos por WhatsApp.`
      : data.error === "El pedido no tiene productos."
        ? "Tu bolsa está vacía."
        : data.error;
    return { status: "invalid", error };
  }

  try {
    const atribucion = await readAttribution();
    const saved = await createOrder({ ...data, origen: "web", atribucion }, String(input?.intento ?? ""));
    // Aviso a la tienda y a Meta después de responder: el cliente no espera a Telegram ni a Meta.
    if (saved.order) {
      const order = saved.order;
      after(() => Promise.all([notifyNewOrder(order), sendCheckoutEvent(order)]));
    }
    return { status: "ok", id: saved.id };
  } catch (error) {
    console.error("[pedidos] No se pudo guardar el pedido:", error);
    return { status: "skipped" };
  }
}
