// Product types and helpers shared by server and client code.
// The live catalog comes from the Google Sheet (see catalog.ts); catalog.json is the
// built-in copy used when the sheet is not configured or cannot be reached.
import fallbackCatalog from "./catalog.json";

export type Gender = "Dama" | "Hombre" | "Unisex";
export type Category = "Perfume" | "Kit";
export type BottleShape = "round" | "tall" | "square" | "flask";

export type Variant = {
  id: string;
  label: string;
  ml: number | null;
  presentation: string | null;
  /** Selling price in COP. */
  price: number;
  /** Photo URL: a path under /public or a Google Drive link. */
  image?: string;
  /** Visible pero sin existencias: no se puede añadir a la bolsa ni pedir. */
  soldOut?: boolean;
};

export type Product = {
  slug: string;
  name: string;
  house: string;
  gender: Gender;
  category: Category;
  isNew: boolean;
  variants: Variant[];
  bottle: { shape: BottleShape; liquid: string; cap: string };
};

export type ProductData = Omit<Product, "bottle">;

const shapes: BottleShape[] = ["round", "tall", "square", "flask"];
const liquids: Record<Gender, string[]> = {
  Dama: ["#E6A163", "#E8B9A0", "#F1D9A8", "#D99A7A"],
  Hombre: ["#8B864C", "#6E3B1E", "#A8642E", "#5F5B2F"],
  Unisex: ["#CD7F32", "#B8712F", "#C9853F", "#D9B45A"],
};
const caps = ["#3A2C22", "#B8975A", "#6B4A2E", "#1F1712"];

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Adds the illustrated-bottle colours used when a product has no photo. */
export function withBottle(p: ProductData): Product {
  const h = hash(p.slug);
  const palette = liquids[p.gender];
  return {
    ...p,
    bottle: {
      shape: shapes[h % shapes.length],
      liquid: palette[(h >>> 3) % palette.length],
      cap: caps[(h >>> 5) % caps.length],
    },
  };
}

export const fallbackProducts: Product[] = (fallbackCatalog as ProductData[]).map(withBottle);

export const genders: { name: Gender; label: string; mood: string; color: string }[] = [
  { name: "Dama", label: "Para ella", mood: "Florales, frutales y gourmand", color: "#E6A163" },
  { name: "Hombre", label: "Para él", mood: "Amaderados, frescos y especiados", color: "#6B4A2E" },
  { name: "Unisex", label: "Unisex", mood: "Ámbar, oud y vainilla para todos", color: "#CD7F32" },
];

export function housesOf(products: Product[]) {
  return Array.from(new Set(products.map((p) => p.house))).sort((a, b) =>
    a === "Línea árabe" ? 1 : b === "Línea árabe" ? -1 : a.localeCompare(b),
  );
}

export function retailPrice(variant: Variant) {
  return variant.price;
}

export function fromPrice(product: Product) {
  return Math.min(...product.variants.map(retailPrice));
}

export function findProduct(products: Product[], slug: string) {
  return products.find((p) => p.slug === slug);
}

export function describe(product: Product) {
  if (product.category === "Kit") {
    return `Un set de ${product.house === "Línea árabe" ? "la línea árabe" : product.house} listo para regalar o para darte un gusto. Pregúntanos por su contenido exacto.`;
  }
  const who = product.gender === "Dama" ? "para ella" : product.gender === "Hombre" ? "para él" : "para compartir";
  return `${product.name} de ${product.house === "Línea árabe" ? "nuestra línea árabe" : product.house}, una fragancia ${who} de la perfumería árabe: intensa, duradera y con gran estela.`;
}
