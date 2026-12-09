// Store-wide settings. Adjust before launch.
export const site = {
  name: "Vitalquimia",
  tagline: "El arte de distribuir esencias globales",
  currency: "COP",
  locale: "es-CO",
  freeShippingFrom: 200000,
  // Full international number without "+" or spaces, e.g. "573001234567"
  whatsapp: "",
  // Contacto y redes del pie de página. Lo que quede vacío no se muestra.
  email: "",
  instagram: "", // usuario sin @, p. ej. "vitalquimia"
  tiktok: "",
  facebook: "", // URL completa de la página
};

const formatter = new Intl.NumberFormat(site.locale, {
  style: "currency",
  currency: site.currency,
  maximumFractionDigits: 0,
});

export function formatPrice(value: number) {
  return formatter.format(value);
}

export function whatsappLink(message: string) {
  const text = encodeURIComponent(message);
  return site.whatsapp
    ? `https://wa.me/${site.whatsapp}?text=${text}`
    : `https://wa.me/?text=${text}`;
}
