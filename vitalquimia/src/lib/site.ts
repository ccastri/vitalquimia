// Store-wide settings. Adjust before launch.
export const site = {
  name: "Vitalquimia",
  tagline: "El arte de distribuir esencias globales",
  currency: "COP",
  locale: "es-CO",
  freeShippingFrom: 200000,
  // Full international number without "+" or spaces, e.g. "573001234567"
  whatsapp: "573219951491",
  // Contacto y redes del pie de página. Lo que quede vacío no se muestra.
  email: "",
  instagram: "", // usuario sin @, p. ej. "vitalquimia"
  tiktok: "",
  facebook: "", // URL completa de la página
  // Píxel de Meta (no es secreto: es público en el HTML). NEXT_PUBLIC_META_PIXEL_ID lo reemplaza.
  metaPixelId: "2291295588104929",
};

const formatter = new Intl.NumberFormat(site.locale, {
  style: "currency",
  currency: site.currency,
  maximumFractionDigits: 0,
});

/**
 * Formas de pago del cierre de compra. Para activar el pago anticipado, pon `enabled: true`
 * (y cuando exista la pasarela, conecta su flujo en src/app/carrito/Checkout.tsx).
 */
export const paymentMethods = [
  {
    id: "contraentrega",
    label: "Contra entrega",
    detail: "Pagas en efectivo al recibir tu pedido.",
    enabled: true,
  },
  {
    id: "anticipado",
    label: "Pago anticipado",
    detail: "Transferencia o pago en línea antes del envío.",
    enabled: false,
  },
] as const;

export type PaymentMethodId = (typeof paymentMethods)[number]["id"];

export function formatPrice(value: number) {
  return formatter.format(value);
}

/** "573219951491" → "+57 321 995 1491" */
export function displayPhone(intl: string) {
  const m = intl.match(/^57(\d{3})(\d{3})(\d{4})$/);
  return m ? `+57 ${m[1]} ${m[2]} ${m[3]}` : `+${intl}`;
}

export function whatsappLink(message: string) {
  const text = encodeURIComponent(message);
  return site.whatsapp
    ? `https://wa.me/${site.whatsapp}?text=${text}`
    : `https://wa.me/?text=${text}`;
}
