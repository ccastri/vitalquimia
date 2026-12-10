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

export function track(event: string, params: { items?: Item[]; value?: number; [k: string]: unknown } = {}) {
  if (typeof window === "undefined") return;
  const payload = { currency: site.currency, ...params };
  window.dataLayer?.push({ ecommerce: null });
  window.dataLayer?.push({ event, ecommerce: payload });
  const meta = metaEvents[event];
  if (meta && window.fbq) {
    window.fbq("track", meta, {
      currency: site.currency,
      value: params.value,
      content_ids: params.items?.map((i) => i.item_id),
      content_type: "product",
      search_string: params.search_term,
    });
  }
}
