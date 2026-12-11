// Avisos a la tienda por Telegram cuando entra un pedido.
//   TELEGRAM_BOT_TOKEN  token del bot (lo da @BotFather)
//   TELEGRAM_CHAT_ID    chat que recibe los avisos: un grupo con los operadores o un chat directo
// Sin estas variables no se envía nada (el pedido se guarda igual). Ver README → "Avisos de pedidos".
import "server-only";
import type { Order } from "./orders-shared";
import { formatPrice } from "./site";

const env = (name: string) => (process.env[name] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");

export const notifyEnabled = () => Boolean(env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_CHAT_ID"));

/** URL pública del panel, para el botón del aviso. */
export function adminUrl(path = "/admin/pedidos") {
  const base =
    env("SITE_URL") ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return base ? `${base.replace(/\/+$/, "")}${path}` : "";
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Envía un mensaje (HTML de Telegram). Lanza error si Telegram lo rechaza. */
export async function sendTelegram(html: string, link?: { text: string; url: string }) {
  const res = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: env("TELEGRAM_CHAT_ID"),
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(link?.url.startsWith("https://") ? { reply_markup: { inline_keyboard: [[link]] } } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { description?: string } | null;
    throw new Error(`Telegram respondió ${res.status}: ${body?.description ?? "sin detalle"}`);
  }
}

/**
 * Aviso de pedido nuevo. Lleva lo necesario para decidir si atenderlo ya (cliente, ciudad, productos,
 * total) pero no la dirección ni el celular: esos se ven en el panel, con sesión.
 */
export async function notifyNewOrder(o: Order) {
  if (!notifyEnabled()) return;
  const lines = o.items.map((i) => `• ${i.cantidad} × ${escape(i.nombre)} (${escape(i.variante)})`).join("\n");
  const html = [
    `🛍 <b>Pedido nuevo ${o.id}</b>`,
    `${escape(o.cliente.nombre)} · ${escape(o.cliente.ciudad)}, ${escape(o.cliente.departamento)}`,
    "",
    lines,
    "",
    `<b>Total: ${formatPrice(o.subtotal)}</b> · ${o.pago === "contraentrega" ? "contra entrega" : escape(o.pago)}`,
    "Escríbele para confirmar.",
  ].join("\n");
  try {
    await sendTelegram(html, { text: "Abrir pedidos", url: adminUrl() });
  } catch (error) {
    // El pedido ya está guardado: un aviso fallido no debe romper nada, solo quedar en el log.
    console.error("[avisos] No se pudo avisar el pedido", o.id, error);
  }
}

/** Aviso de stock bajo o agotado después de una venta (spec 002, CA-13). Nunca lanza. */
export async function notifyStock(items: { nombre: string; saldo: number }[]) {
  if (!notifyEnabled() || !items.length) return;
  const lines = items.map((i) => (i.saldo <= 0 ? `✕ <b>Agotado</b>: ${escape(i.nombre)}` : `⚠ Quedan <b>${i.saldo}</b>: ${escape(i.nombre)}`));
  try {
    await sendTelegram(["📦 <b>Stock</b>", ...lines].join("\n"), { text: "Abrir inventario", url: adminUrl("/admin/inventario") });
  } catch (error) {
    console.error("[avisos] No se pudo avisar el stock", error);
  }
}
