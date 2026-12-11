// Loads the store catalog. One row per presentation; rows that share an `id` become one product.
// Sources, in order:
//   1. The catalog JSON in S3, edited from /admin (when S3_BUCKET and S3_PUBLIC_URL are set).
//   2. The "Vitalquimia — Catálogo tienda" Google Sheet as CSV (CATALOG_SHEET_CSV_URL).
//   3. The built-in catalog.json.
// Saving in /admin calls updateTag("catalog"), so changes show up right away.
import { cacheLife, cacheTag } from "next/cache";
import { COLUMNS, isKitType, rowsToTable, slugify, toNumber, variantIdentity } from "./catalog-rows";
import { fallbackProducts, withBottle, type Category, type Gender, type Product, type ProductData } from "./products";
import { readCatalog, s3Enabled } from "./s3";
import { applyStock, listStock, stockEnabled } from "./stock";

export async function getCatalog(): Promise<Product[]> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  cacheTag("catalog");
  const products = await loadProducts();
  // Stock (spec 002): una presentación controlada con 0 unidades se muestra agotada. Si no se puede leer,
  // la tienda sigue como antes del stock (al pedir y al confirmar se vuelve a comprobar).
  if (!stockEnabled()) return products;
  try {
    return applyStock(products, await listStock());
  } catch (error) {
    console.error("[catalog] Could not read stock:", error);
    return products;
  }
}

async function loadProducts(): Promise<Product[]> {
  if (s3Enabled()) {
    try {
      const stored = await readCatalog();
      const products = stored ? rowsToProducts(rowsToTable(stored.data.rows)) : [];
      if (products.length) return products;
      console.error("[catalog] The S3 catalog is missing or empty; run `pnpm migrar` (see README).");
    } catch (error) {
      console.error("[catalog] Could not read the S3 catalog:", error);
    }
  }

  const url = process.env.CATALOG_SHEET_CSV_URL;
  if (!url) return fallbackProducts;
  try {
    const res = await fetch(url, { redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const products = rowsToProducts(parseCsv(await res.text()));
    if (!products.length) throw new Error("the sheet has no active products");
    return products;
  } catch (error) {
    console.error("[catalog] Could not read the Google Sheet, using catalog.json:", error);
    return fallbackProducts;
  }
}

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const yes = (s: string) => /^(si|sí|yes|x|1|true)$/i.test(s.trim());


function asGender(s: string): Gender {
  const v = s.trim().toLowerCase();
  if (v.startsWith("dam") || v.startsWith("muj") || v === "ella") return "Dama";
  if (v.startsWith("hom") || v === "él" || v === "el") return "Hombre";
  return "Unisex";
}

function asCategory(s: string): Category {
  return isKitType(s) ? "Kit" : "Perfume";
}

/** Turns a Google Drive share link into a direct image URL; other URLs pass through. */
export function imageUrl(raw: string): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  const id = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/.exec(s)?.[1];
  if (id) return `https://lh3.googleusercontent.com/d/${id}=w1200`;
  if (s.startsWith("/") || s.startsWith("https://")) return s;
  return undefined;
}

export function rowsToProducts(rows: string[][]): Product[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const index = Object.fromEntries(COLUMNS.map((c) => [c, header.findIndex((h) => slugify(h) === c)]));
  const get = (r: string[], c: string) => (index[c] >= 0 ? (r[index[c]] ?? "").trim() : "");

  const byId = new Map<string, ProductData>();
  for (const r of body) {
    const name = get(r, "nombre");
    if (!name) continue;
    if (index.activo >= 0 && !yes(get(r, "activo"))) continue;
    const price = toNumber(get(r, "precio")) || toNumber(get(r, "costo"));
    if (!price) continue;

    const category = asCategory(get(r, "tipo"));
    const { slug, variantId: id, label, ml, presentation } = variantIdentity({
      id: get(r, "id"),
      nombre: name,
      tipo: get(r, "tipo"),
      ml: get(r, "ml"),
      presentacion: get(r, "presentacion"),
    });

    let product = byId.get(slug);
    if (!product) {
      product = {
        slug,
        name,
        house: get(r, "casa") || "Línea árabe",
        gender: asGender(get(r, "para")),
        category,
        isNew: yes(get(r, "nuevo")),
        variants: [],
      };
      byId.set(slug, product);
    }
    if (product.variants.some((v) => v.id === id)) continue;
    product.variants.push({
      id,
      label,
      ml,
      presentation,
      price,
      image: imageUrl(get(r, "foto")),
      ...(yes(get(r, "agotado")) ? { soldOut: true } : {}),
    });
  }

  return [...byId.values()].map((p) => {
    p.variants.sort((a, b) => a.price - b.price);
    return withBottle(p);
  });
}
