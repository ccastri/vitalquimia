// Validación de una fila del catálogo: la usan el editor de /admin y la carga masiva desde Excel.
import "server-only";
import { COLUMNS, GENDERS, PRESENTATIONS, TYPES, slugify, type CatalogRow } from "./catalog-rows";

// Las URLs de foto pueden pasar de 200 caracteres (nombre del producto en la ruta): no se cortan.
const clean = (v: unknown, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const digits = (v: unknown) => String(v ?? "").replace(/\.0+$/, "").replace(/[^\d]/g, "").slice(0, 9);

/** Acepta "dama", "DAMA" o "Dáma" como "Dama": en Excel es fácil escribirlo distinto. */
const pick = (v: string, options: readonly string[]) => options.find((o) => slugify(o) === slugify(v)) ?? v;

/** "SI" para lo que en Excel suele escribirse como sí: SI, Sí, si, x, 1, verdadero. */
const yes = (v: string) => /^(s[ií]|x|1|true|verdadero)$/i.test(v.trim());

/**
 * Limpia y valida una fila. `keptPhotos`: fotos que ya están en el catálogo; se aceptan tal cual
 * aunque vengan de otro origen (p. ej. filas antiguas), para que una carga masiva no las bloquee.
 */
export function validateRow(
  input: CatalogRow,
  keptPhotos?: Set<string>,
): Omit<CatalogRow, "actualizado_por" | "actualizado"> | string {
  const row = Object.fromEntries(COLUMNS.map((c) => [c, clean(input?.[c], c === "foto" ? 500 : 200)])) as Record<
    (typeof COLUMNS)[number],
    string
  >;

  row.nombre = row.nombre.slice(0, 120);
  if (!row.nombre) return "El nombre es obligatorio.";
  row.id = slugify(row.id || row.nombre);
  row.casa ||= "Línea árabe";
  row.para = pick(row.para, GENDERS);
  row.tipo = pick(row.tipo, TYPES);
  row.presentacion = pick(row.presentacion, PRESENTATIONS);
  if (!(GENDERS as readonly string[]).includes(row.para)) return "«Para» debe ser Dama, Hombre o Unisex.";
  if (!(TYPES as readonly string[]).includes(row.tipo)) return "«Tipo» debe ser Perfume o Kit.";
  if (!(PRESENTATIONS as readonly string[]).includes(row.presentacion)) return "Presentación no válida.";
  row.ml = digits(row.ml);
  row.costo = digits(row.costo);
  row.precio = digits(row.precio);
  if (!Number(row.precio)) return "El precio de venta es obligatorio.";
  row.nuevo = yes(row.nuevo) ? "SI" : "NO";
  row.activo = yes(row.activo) ? "SI" : "NO";
  row.agotado = yes(row.agotado) ? "SI" : "NO";

  // Si la URL trae espacios o tildes (p. ej. pegada a mano en el Excel), se guarda codificada para que no se rompa.
  if (/^https?:\/\//.test(row.foto)) {
    try {
      row.foto = new URL(row.foto).href;
    } catch {
      return "La URL de la foto no es válida.";
    }
  }
  const s3Base = (process.env.S3_PUBLIC_URL ?? "").replace(/\/+$/, "") + "/";
  const okPhoto =
    !row.foto ||
    keptPhotos?.has(row.foto) ||
    row.foto.startsWith("/products/") ||
    (s3Base.length > 1 && row.foto.startsWith(s3Base));
  if (!okPhoto) return "La foto debe subirse desde este panel.";
  return row;
}
