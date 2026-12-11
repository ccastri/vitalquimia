// API de Conversiones de Meta: eventos enviados desde el servidor. No los frena un bloqueador de
// anuncios y llevan los datos del cliente cifrados (celular, nombre, ciudad), lo que mejora la
// coincidencia con personas en Meta y, con eso, la optimización y el ROAS reportado.
//
//   InitiateCheckout  al registrar el pedido en el checkout (mismo event_id que el Píxel → Meta lo cuenta una vez)
//   Purchase          cuando un operador lo pasa a "Confirmado": la venta real, con su valor
//
// Sin META_CAPI_TOKEN no se envía nada. Fuera de producción solo se envía con META_TEST_EVENT_CODE,
// para no mezclar pruebas con datos reales.
import "server-only";
import { capiEnabled, capiToken, graph, hashed, pixelId, siteUrl } from "./meta";
import type { Order } from "./orders-shared";
import { site } from "./site";

type EventName = "InitiateCheckout" | "Purchase";

export const checkoutEventId = (orderId: string) => `checkout-${orderId}`;
const purchaseEventId = (orderId: string) => `compra-${orderId}`;

function shouldSend() {
  if (!capiEnabled()) return false;
  return process.env.VERCEL_ENV === "production" || Boolean(process.env.META_TEST_EVENT_CODE);
}

function userData(order: Order) {
  const a = order.atribucion ?? {};
  const [first, ...rest] = order.cliente.nombre.trim().split(/\s+/);
  return {
    ph: [hashed(order.cliente.celular, "phone")].filter(Boolean),
    fn: [hashed(first)].filter(Boolean),
    ln: [hashed(rest.join(" "))].filter(Boolean),
    ct: [hashed(order.cliente.ciudad)].filter(Boolean),
    st: [hashed(order.cliente.departamento)].filter(Boolean),
    country: [hashed("co")],
    // Mismo cliente = mismo celular: Meta reconoce compras repetidas.
    external_id: [hashed(order.cliente.celular, "phone")].filter(Boolean),
    client_ip_address: a.ip,
    client_user_agent: a.ua,
    fbp: a.fbp,
    fbc: a.fbc,
  };
}

function buildEvent(name: EventName, order: Order, eventId: string) {
  const web = order.origen !== "manual";
  return {
    event_name: name,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    // Un pedido registrado a mano llegó por WhatsApp: se reporta como chat, no como web.
    action_source: web ? "website" : "chat",
    ...(web ? { event_source_url: `${siteUrl()}/carrito` } : {}),
    user_data: userData(order),
    custom_data: {
      currency: site.currency,
      value: order.subtotal,
      order_id: order.id,
      content_type: "product",
      content_ids: order.items.map((i) => `${i.slug}/${i.varianteId}`),
      contents: order.items.map((i) => ({ id: `${i.slug}/${i.varianteId}`, quantity: i.cantidad, item_price: i.precio })),
      num_items: order.items.reduce((n, i) => n + i.cantidad, 0),
    },
  };
}

async function send(events: ReturnType<typeof buildEvent>[]) {
  const res = await graph<{ events_received?: number; fbtrace_id?: string }>(`${pixelId()}/events`, {
    method: "POST",
    token: capiToken(),
    body: { data: events, ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}) },
  });
  return res.events_received ?? 0;
}

/** Pedido nuevo desde el checkout. Nunca lanza: un fallo de Meta no puede afectar el pedido. */
export async function sendCheckoutEvent(order: Order) {
  if (!shouldSend()) return;
  try {
    await send([buildEvent("InitiateCheckout", order, checkoutEventId(order.id))]);
  } catch (error) {
    console.error("[meta] No se pudo enviar InitiateCheckout:", error instanceof Error ? error.message : error);
  }
}

/**
 * Venta confirmada. `mark` marca el pedido en la base (solo la primera vez devuelve true), así un
 * pedido que se confirma dos veces no se cuenta doble. Nunca lanza.
 */
export async function sendPurchaseEvent(order: Order, mark: (id: string) => Promise<boolean>) {
  if (!shouldSend()) return;
  try {
    if (!(await mark(order.id))) return;
    await send([buildEvent("Purchase", order, purchaseEventId(order.id))]);
  } catch (error) {
    console.error("[meta] No se pudo enviar Purchase:", error instanceof Error ? error.message : error);
  }
}

/** Evento de prueba para /admin/estado. Solo con META_TEST_EVENT_CODE (aparece en "Probar eventos"). */
export async function sendTestEvent(): Promise<{ ok: true; recibidos: number } | { ok: false; error: string }> {
  if (!capiEnabled()) return { ok: false, error: "Falta META_CAPI_TOKEN." };
  if (!process.env.META_TEST_EVENT_CODE) return { ok: false, error: "Define META_TEST_EVENT_CODE para enviar una prueba sin ensuciar los datos." };
  const fake: Order = {
    id: "VQ-000000-TEST",
    tipo: "pedido",
    creado: new Date().toISOString(),
    estado: "confirmado",
    cliente: { nombre: "Prueba Tienda", celular: "3000000000", departamento: "Antioquia", ciudad: "Medellín", direccion: "", barrio: "", notas: "" },
    items: [{ slug: "prueba", varianteId: "unico", nombre: "Prueba", variante: "Único", cantidad: 1, precio: 1000, total: 1000 }],
    subtotal: 1000,
    envioGratis: false,
    pago: "contraentrega",
    origen: "web",
  };
  try {
    return { ok: true, recibidos: await send([buildEvent("Purchase", fake, `prueba-${Date.now()}`)]) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
