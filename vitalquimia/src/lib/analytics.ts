// Eventos de comercio electrónico con los nombres de GA4. Se envían a Google Tag Manager
// (window.dataLayer) y al Píxel de Meta (window.fbq) solo si están instalados; si no, no hacen nada.
// Para activarlos defina NEXT_PUBLIC_GTM_ID y/o NEXT_PUBLIC_META_PIXEL_ID (ver src/app/layout.tsx).
import type { Product, Variant } from "./products";
import { site } from "./site";

type Item = { item_id: string; item_name: string; item_brand: string; item_category: string; item_variant?: string; price: number; quantity?: number; index?: number };

declare global {
  interface Window {
    dataLayer?: unknown[];
    fbq?: (...args: unknown[]) => void;
  }
}

export function toItem(product: Product, variant: Variant = product.variants[0], quantity = 1): Item {
  return {
    item_id: `${product.slug}/${variant.id}`,
    item_name: product.name,
    item_brand: product.house,
    item_category: product.category === "Kit" ? "Kit" : product.gender,
    item_variant: variant.label,
    price: variant.price,
    quantity,
  };
}

const metaEvents: Record<string, string> = {
  view_item: "ViewContent",
  add_to_cart: "AddToCart",
  begin_checkout: "InitiateCheckout",
  add_payment_info: "AddPaymentInfo",
  search: "Search",
  generate_lead: "Contact",
};

/** Mismo event_id que envía el servidor (src/lib/meta-capi.ts): Meta cuenta el evento una sola vez. */
export const checkoutEventId = (orderId: string) => `checkout-${orderId}`;

export function track(event: string, params: { items?: Item[]; value?: number; event_id?: string; [k: string]: unknown } = {}) {
  if (typeof window === "undefined") return;
  const { event_id, ...rest } = params;
  const payload = { currency: site.currency, ...rest };
  window.dataLayer?.push({ ecommerce: null });
  window.dataLayer?.push({ event, ecommerce: payload, ...(event_id ? { event_id } : {}) });
  const meta = metaEvents[event];
  if (meta && window.fbq) {
    const items = params.items ?? [];
    const data = {
      currency: site.currency,
      value: params.value,
      content_type: "product",
      content_ids: items.length ? items.map((i) => i.item_id) : undefined,
      contents: items.length ? items.map((i) => ({ id: i.item_id, quantity: i.quantity ?? 1, item_price: i.price })) : undefined,
      num_items: items.length ? items.reduce((n, i) => n + (i.quantity ?? 1), 0) : undefined,
      content_name: items.length === 1 ? items[0].item_name : undefined,
      content_category: items.length === 1 ? items[0].item_category : undefined,
      search_string: params.search_term,
      method: params.method,
    };
    if (event_id) window.fbq("track", meta, data, { eventID: event_id });
    else window.fbq("track", meta, data);
  }
}

/**
 * Coincidencia avanzada del Píxel: con los datos que el cliente escribió en el checkout, Meta
 * reconoce a más personas (el Píxel los cifra en el navegador antes de enviarlos).
 */
export function identify(user: { celular: string; nombre: string; ciudad: string; departamento: string }) {
  if (typeof window === "undefined" || !window.fbq) return;
  const id = process.env.NEXT_PUBLIC_META_PIXEL_ID || site.metaPixelId;
  const plain = (s: string) => s.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const phone = user.celular.replace(/\D/g, "");
  const [fn, ...ln] = user.nombre.trim().split(/\s+/);
  window.fbq("init", id, {
    ph: phone ? `57${phone}` : undefined,
    external_id: phone ? `57${phone}` : undefined,
    fn: plain(fn ?? "") || undefined,
    ln: plain(ln.join(" ")) || undefined,
    ct: plain(user.ciudad) || undefined,
    st: plain(user.departamento) || undefined,
    country: "co",
  });
}
