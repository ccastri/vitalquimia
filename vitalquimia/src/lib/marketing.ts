// Marketing de la tienda: todo lo que cambia por campaña vive aquí, sin tocar componentes.
//
// Enlaces para pauta (Instagram, Meta Ads, WhatsApp), todos combinables y con UTM:
//   /tienda?g=Dama                     colección "Para ella" con su portada
//   /tienda?g=Hombre&h=Armaf           para él, solo Armaf
//   /tienda?c=Kit                      kits de regalo
//   /tienda?p=hasta-60                 rango de precio (ver `priceRanges`)
//   /tienda?pr=Cofre                   solo presentaciones de regalo
//   /tienda?q=khamrah                  búsqueda
//   /tienda?promo=navidad              banner de campaña (ver `campaigns`)
//   /tienda?g=Dama&utm_source=ig&utm_campaign=dia-madre   (los UTM los lee Analytics/Meta)
import type { Gender } from "./products";

/** Mensajes que rotan en la barra superior. Use solo promesas que la tienda cumpla. */
export const announcements = [
  "Envío gratis en compras desde $200.000",
  "Asesoría personalizada por WhatsApp",
  "Muchas fragancias en caja o en cofre de regalo",
];

/** Beneficios que se muestran bajo la portada de la tienda. */
export const trustPoints = [
  { icon: "truck", title: "Envío gratis", text: "En compras desde $200.000" },
  { icon: "chat", title: "Asesoría uno a uno", text: "Te ayudamos a elegir por WhatsApp" },
  { icon: "gift", title: "Listo para regalar", text: "Presentaciones en caja y cofre" },
  { icon: "check", title: "Pedido confirmado", text: "Te confirmamos disponibilidad y envío" },
] as const;

/** Portada de cada colección. La clave coincide con el parámetro de la URL. */
export type Collection = {
  eyebrow: string;
  title: string;
  /** Titular de la portada: primera parte normal, segunda en itálica dorada. */
  headline: [string, string];
  subtitle: string;
  /** Texto para compartir en redes y buscadores. */
  seo: string;
  /** Fondo pastel de la portada de la colección. */
  bg: string;
};

const base: Collection = {
  eyebrow: "Catálogo 2026",
  title: "Toda la tienda",
  headline: ["Tu próxima", "esencia favorita"],
  subtitle: "Perfumería árabe de las casas más buscadas, elegida una a una.",
  seo: "Perfumes árabes y kits de regalo: Lattafa, Armaf, Afnan, Al Haramain, Orientica y más.",
  bg: "#F5E6DA",
};

export const collections: Record<"todo" | Gender | "Kit", Collection> = {
  todo: base,
  Dama: {
    eyebrow: "Colección para ella",
    title: "Perfumes para dama",
    headline: ["Huele a", "inolvidable"],
    subtitle: "Florales, frutales y gourmand: Yara, Khamrah, Bharara y más, con estela que se nota.",
    seo: "Perfumes árabes para dama: Yara, Bharara, Orientica, Lattafa y más. Asesoría por WhatsApp.",
    bg: "#F4DFDC",
  },
  Hombre: {
    eyebrow: "Colección para él",
    title: "Perfumes para hombre",
    headline: ["Presencia que", "se nota"],
    subtitle: "Amaderados, frescos y especiados: Club de Nuit, 9PM, Asad, Odyssey y más.",
    seo: "Perfumes árabes para hombre: Club de Nuit, 9PM, Asad, Odyssey y más. Asesoría por WhatsApp.",
    bg: "#EFE2D5",
  },
  Unisex: {
    eyebrow: "Para compartir",
    title: "Perfumes unisex",
    headline: ["Ámbar, oud", "y vainilla"],
    subtitle: "Ámbar, oud y vainilla para todos: Khamrah, Amber Oud, Orientica y más.",
    seo: "Perfumes árabes unisex: Khamrah, Amber Oud, Orientica y más.",
    bg: "#F7EEDB",
  },
  Kit: {
    eyebrow: "Para regalar",
    title: "Kits y sets de regalo",
    headline: ["Regalos que", "enamoran"],
    subtitle: "Minis, cremas y splash en sets listos para entregar. Pregúntanos por el contenido exacto.",
    seo: "Kits y sets de perfumes árabes listos para regalar.",
    bg: "#F5ECD7",
  },
};

/** Rangos de precio del filtro. `id` es lo que va en la URL (?p=). */
export const priceRanges = [
  { id: "hasta-60", label: "Hasta $60.000", min: 0, max: 60000 },
  { id: "60-80", label: "$60.000 – $80.000", min: 60000, max: 80000 },
  { id: "mas-80", label: "Más de $80.000", min: 80000, max: Infinity },
] as const;

/**
 * Banners de campaña que se activan con ?promo=<clave>. Sin promo activa no se muestra nada.
 * No anuncie descuentos que no estén aplicados en los precios del catálogo.
 */
export const campaigns: Record<string, { title: string; text: string; cta?: { label: string; href: string } }> = {
  navidad: {
    title: "Regalos de Navidad",
    text: "Cofres y kits listos para entregar. Te ayudamos a elegir por WhatsApp.",
    cta: { label: "Ver kits", href: "/tienda?c=Kit&promo=navidad" },
  },
  "dia-madre": {
    title: "Para mamá",
    text: "Fragancias para ella en cofre de regalo.",
    cta: { label: "Ver cofres para ella", href: "/tienda?g=Dama&pr=Cofre&promo=dia-madre" },
  },
};

/**
 * Productos que marketing quiere empujar (por `id` del catálogo). Se muestran primero en
 * "Recomendados" y llevan la insignia "Favorito". Déjelo vacío si no hay una selección real.
 */
export const featured: string[] = [];

/** Cada cuántos productos aparece la tarjeta de asesoría dentro de la grilla. */
export const adviceTileEvery = 12;
