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

/** "$55.000", "55,000", "55000" or "55000.0" (Excel/Sheets decimal) → 55000 */
export const toNumber = (s: string) => {
  const digits = s.replace(/\.0+$/, "").replace(/[^\d]/g, "");
  return digits ? Number(digits) : NaN;
};

export const isKitType = (tipo: string) => /^(kit|set)/i.test(tipo.trim());

/**
 * Identidad de una presentación, la única fuente de slug, etiqueta e id de variante. La usan la tienda
 * (`rowsToProducts`), el inventario (`rowSku`) y Meta: si cambia aquí, cambia en todos a la vez.
 */
export function variantIdentity(r: { id: string; nombre: string; tipo: string; ml: string; presentacion: string }) {
  const slug = slugify(r.id.trim() || r.nombre.trim());
  const ml = toNumber(r.ml);
  const presentation = r.presentacion.trim() || null;
  const kit = isKitType(r.tipo);
  const label = [!kit && ml ? `${ml} ml` : null, presentation].filter(Boolean).join(" · ") || "Único";
  return { slug, variantId: slugify(label), label, ml: ml || null, presentation, kit };
}

/** SKU de una fila del catálogo: "slug/variante", igual al content_id del Píxel y al id en Meta. */
export const rowSku = (r: CatalogRow) => {
  const v = variantIdentity(r);
  return `${v.slug}/${v.variantId}`;
};
