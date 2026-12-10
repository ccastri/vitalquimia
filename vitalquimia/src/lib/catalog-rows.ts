// Catalog rows: one row per presentation of a product, with the same columns as the
// "Vitalquimia — Catálogo tienda" sheet. Shared by the store, the /admin panel and the
// migration script's output format.

export const COLUMNS = [
  "id",
  "nombre",
  "casa",
  "para",
  "tipo",
  "presentacion",
  "ml",
  "costo",
  "precio",
  "foto",
  "nuevo",
  "activo",
  // SI: se sigue viendo en la tienda pero no se puede comprar (sin existencias).
  "agotado",
] as const;

export type Column = (typeof COLUMNS)[number];

export type CatalogRow = Record<Column, string> & {
  /** Operator who last saved the row (set by the /admin panel). */
  actualizado_por?: string;
  /** ISO date of the last save. */
  actualizado?: string;
};

/** Precio sugerido para una presentación, pendiente de que un administrador lo apruebe o lo descarte. */
export type PriceSuggestion = {
  precio: number;
  /** Cómo aparece el producto en la lista, para revisar el cruce de nombres. */
  nombreLista: string;
  /** Archivo del que salió, p. ej. «Vitalquimia SAS.xlsx». */
  archivo: string;
  cargado: string;
  por: string;
};

/** Shape of the catalog JSON stored in S3. */
export type StoredCatalog = {
  rows: CatalogRow[];
  updatedAt: string;
  updatedBy?: string;
  /** Precios sugeridos por presentación (rowKey). La tienda no los usa: solo /admin. */
  sugeridos?: Record<string, PriceSuggestion>;
};

export const GENDERS = ["Dama", "Hombre", "Unisex"] as const;
export const TYPES = ["Perfume", "Kit"] as const;
export const PRESENTATIONS = ["", "Caja", "Cofre", "Bolso"] as const;

export const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Identifies a presentation: same product id + presentation + size. */
export const rowKey = (r: Pick<CatalogRow, "id" | "presentacion" | "ml">) =>
  `${slugify(r.id)}|${slugify(r.presentacion)}|${r.ml.replace(/[^\d]/g, "")}`;

export const emptyRow = (): CatalogRow => ({
  id: "",
  nombre: "",
  casa: "",
  para: "Unisex",
  tipo: "Perfume",
  presentacion: "",
  ml: "100",
  costo: "",
  precio: "",
  foto: "",
  nuevo: "NO",
  activo: "SI",
  agotado: "NO",
});

/** Rows as a header + values table, the input format of `rowsToProducts`. */
export const rowsToTable = (rows: CatalogRow[]): string[][] => [
  [...COLUMNS],
  ...rows.map((r) => COLUMNS.map((c) => r[c] ?? "")),
];
