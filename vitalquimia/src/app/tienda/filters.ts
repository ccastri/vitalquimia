// Filtros de la tienda: estado en la URL (enlaces compartibles para pauta) y lógica pura.
import { featured, priceRanges } from "@/lib/marketing";
import { fromPrice, type Product } from "@/lib/products";

export type Sort = "relevancia" | "precio-asc" | "precio-desc" | "nombre";

export type Filters = {
  g: string; // Dama | Hombre | Unisex
  c: string; // Perfume | Kit
  h: string; // casa
  p: string; // rango de precio (priceRanges.id)
  pr: string; // presentación: Caja | Cofre | Bolso
  n: string; // "1" = solo nuevos
  q: string; // búsqueda
  o: Sort;
};

export const filterKeys = ["g", "c", "h", "p", "pr", "n", "q"] as const;
export type FilterKey = (typeof filterKeys)[number];

export function readFilters(params: URLSearchParams): Filters {
  const o = params.get("o") as Sort | null;
  return {
    g: params.get("g") ?? "",
    c: params.get("c") ?? "",
    h: params.get("h") ?? "",
    p: params.get("p") ?? "",
    pr: params.get("pr") ?? "",
    n: params.get("n") ?? "",
    q: params.get("q") ?? "",
    o: o && ["precio-asc", "precio-desc", "nombre"].includes(o) ? o : "relevancia",
  };
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function matches(p: Product, f: Filters, skip?: FilterKey) {
  const range = priceRanges.find((r) => r.id === f.p);
  const q = norm(f.q.trim());
  return (
    (skip === "g" || !f.g || p.gender === f.g) &&
    (skip === "c" || !f.c || p.category === f.c) &&
    (skip === "h" || !f.h || p.house === f.h) &&
    (skip === "p" || !range || p.variants.some((v) => v.price >= range.min && v.price < range.max)) &&
    (skip === "pr" || !f.pr || p.variants.some((v) => v.presentation === f.pr)) &&
    (skip === "n" || !f.n || p.isNew) &&
    (skip === "q" || !q || norm(`${p.name} ${p.house} ${p.gender}`).includes(q))
  );
}

function rank(p: Product) {
  return (featured.includes(p.slug) ? 4 : 0) + (p.isNew ? 2 : 0) + (p.variants.some((v) => v.image) ? 1 : 0);
}

export function applyFilters(products: Product[], f: Filters) {
  const list = products.filter((p) => matches(p, f));
  if (f.o === "precio-asc") list.sort((a, b) => fromPrice(a) - fromPrice(b));
  else if (f.o === "precio-desc") list.sort((a, b) => fromPrice(b) - fromPrice(a));
  else if (f.o === "nombre") list.sort((a, b) => a.name.localeCompare(b.name));
  else list.sort((a, b) => rank(b) - rank(a));
  return list;
}

/** Cuántos productos quedarían al elegir `value` en `key`, manteniendo los demás filtros. */
export function facetCount(products: Product[], f: Filters, key: FilterKey, value: string) {
  return products.filter((p) => matches(p, { ...f, [key]: value }, value ? undefined : key)).length;
}

export function activeCount(f: Filters) {
  return filterKeys.filter((k) => k !== "q" && f[k]).length;
}
