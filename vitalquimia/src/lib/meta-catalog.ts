// Sincronización del catálogo con Meta (Commerce Manager) por la API, sin feed público.
// Una sola fuente de verdad: el catálogo de la tienda en S3. La tienda le envía a Meta los productos
// (crear o actualizar) y borra los que ya no están visibles. Se dispara sola al guardar el catálogo en
// /admin y con el botón «Sincronizar ahora» de /admin/campanas.
//
// - id = "<slug>/<variante>": el mismo content_id que envían el Píxel y la API de Conversiones.
// - Fotos: Meta no acepta todas las .webp, así que se guarda una copia JPG cuadrada en S3
//   (productos/meta/…, servida por CloudFront). Solo se genera la primera vez o cuando cambia la foto.
// - Sin foto no se envía (Meta exige imagen); queda listado como problema.
// - custom_label_0…4 sirven para armar conjuntos de productos y campañas por segmento.
//
// Requiere META_CATALOG_ID y un token con catalog_management, con el catálogo asignado al usuario del sistema.
import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import sharp from "sharp";
import { getCatalog, rowsToProducts } from "./catalog";
import { rowsToTable } from "./catalog-rows";
import { adsToken, catalogId, graph, siteUrl } from "./meta";
import { describe, type Product, type Variant } from "./products";
import { objectExists, putPublicFile, readCatalog, s3Enabled } from "./s3";
import { applyStock, listStock, stockEnabled } from "./stock";
import { site } from "./site";

export const metaCatalogEnabled = () => Boolean(catalogId() && adsToken());

export type CatalogItem = Record<string, string>;
export type CatalogProblem = { id: string; nombre: string; problema: string };
export type SyncResult = {
  enviados: number;
  borrados: number;
  problemas: CatalogProblem[];
  /** Estado del lote en Meta: "finished", "in_progress"… */
  estado: string;
  errores: string[];
};

const GENDER = { Dama: "female", Hombre: "male", Unisex: "unisex" } as const;
const GENDER_LABEL = { Dama: "Para ella", Hombre: "Para él", Unisex: "Unisex" } as const;

function priceBand(price: number) {
  if (price < 60000) return "Hasta 60 mil";
  if (price < 100000) return "60 a 100 mil";
  if (price < 150000) return "100 a 150 mil";
  return "Más de 150 mil";
}

export const contentId = (p: Product, v: Variant) => `${p.slug}/${v.id}`;

/**
 * Catálogo recién leído de S3 (sin la caché de la tienda), para enviar justo lo que se acaba de guardar, con el
 * stock aplicado (spec 002) y las unidades por SKU para Meta.
 */
export async function freshProducts(): Promise<{ products: Product[]; units: Map<string, number> }> {
  const units = new Map<string, number>();
  if (stockEnabled()) {
    for (const [sku, r] of await listStock()) if (r.unidades !== null) units.set(sku, r.unidades);
  }
  if (s3Enabled()) {
    const stored = await readCatalog();
    return { products: stored ? applyStock(rowsToProducts(rowsToTable(stored.data.rows)), units) : [], units };
  }
  return { products: await getCatalog(), units };
}

/** Copia JPG de la foto en S3: cuadrada sobre blanco, de 600 a 1200 px (Meta pide mínimo 500 × 500). */
export async function jpgFor(p: Product, v: Variant): Promise<string> {
  const source = v.image!;
  if (!s3Enabled()) return source.startsWith("/") ? `${siteUrl()}${source}` : source;
  const hash = createHash("sha1").update(source).digest("hex").slice(0, 10);
  const key = `productos/meta/${p.slug}/${v.id}.${hash}.jpg`;
  if (!(await objectExists(key))) {
    const res = await fetch(source.startsWith("/") ? `${siteUrl()}${source}` : source, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`no se pudo leer la foto (HTTP ${res.status})`);
    const input = sharp(Buffer.from(await res.arrayBuffer())).rotate();
    const { width = 0, height = 0 } = await input.metadata();
    const side = Math.min(1200, Math.max(600, width, height));
    const jpg = await input
      .resize({ width: side, height: side, fit: "contain", background: "#ffffff" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
    return putPublicFile(key, new Uint8Array(jpg), "image/jpeg");
  }
  return `${(process.env.S3_PUBLIC_URL ?? "").replace(/\/+$/, "")}/${key}`;
}

/** Corre `fn` sobre la lista con a lo sumo `n` tareas a la vez. */
async function pool<T, R>(list: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, list.length) }, async () => {
      while (i < list.length) {
        const k = i++;
        out[k] = await fn(list[k]);
      }
    }),
  );
  return out;
}

export async function buildCatalogItems(): Promise<{ items: CatalogItem[]; problems: CatalogProblem[] }> {
  const { products, units } = await freshProducts();
  const base = siteUrl();
  const problems: CatalogProblem[] = [];
  const pairs = products.flatMap((p) => p.variants.map((v) => ({ p, v })));
  const built = await pool(pairs, 6, async ({ p, v }): Promise<CatalogItem | null> => {
    const id = contentId(p, v);
    const nombre = `${p.name} · ${v.label}`;
    if (!v.image) {
      problems.push({ id, nombre, problema: "Sin foto: Meta no lo acepta" });
      return null;
    }
    let image: string;
    try {
      image = await jpgFor(p, v);
    } catch (error) {
      problems.push({ id, nombre, problema: `Foto: ${error instanceof Error ? error.message : String(error)}` });
      return null;
    }
    const isKit = p.category === "Kit";
    return {
      id,
      title: [p.name, p.house !== "Línea árabe" ? p.house : null, v.label !== "Único" ? v.label : null].filter(Boolean).join(" · ").slice(0, 150),
      description: describe(p).slice(0, 5000),
      availability: v.soldOut ? "out of stock" : "in stock",
      condition: "new",
      price: `${v.price}.00 ${site.currency}`,
      link: `${base}/producto/${encodeURIComponent(p.slug)}`,
      image_link: image,
      brand: p.house,
      google_product_category: isKit
        ? "Health & Beauty > Personal Care > Cosmetics"
        : "Health & Beauty > Personal Care > Cosmetics > Perfume & Cologne",
      product_type: `${p.category} > ${GENDER_LABEL[p.gender]}`,
      item_group_id: p.slug,
      gender: GENDER[p.gender],
      ...(v.ml ? { size: `${v.ml} ml` } : {}),
      age_group: "adult",
      custom_label_0: GENDER_LABEL[p.gender],
      custom_label_1: v.presentation ?? (isKit ? "Kit" : "Sin presentación"),
      custom_label_2: priceBand(v.price),
      custom_label_3: p.isNew ? "Nuevo" : "Catálogo",
      custom_label_4: p.house,
      // Unidades reales si el SKU está controlado (spec 002, CA-9).
      ...(units.has(id) ? { quantity_to_sell_on_facebook: String(Math.max(0, units.get(id)!)) } : {}),
    };
  });
  return { items: built.filter((x): x is CatalogItem => x !== null), problems };
}

/** Ids (retailer_id) de los productos que Meta tiene hoy en el catálogo. */
export async function metaRetailerIds(): Promise<string[]> {
  const ids: string[] = [];
  let after: string | undefined;
  for (let page = 0; page < 20; page++) {
    const res = await graph<{ data: { retailer_id: string }[]; paging?: { cursors?: { after?: string }; next?: string } }>(
      `${catalogId()}/products`,
      { params: { fields: "retailer_id", limit: 500, ...(after ? { after } : {}) } },
    );
    ids.push(...res.data.map((d) => d.retailer_id));
    after = res.paging?.next ? res.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return ids;
}

type BatchStatus = { data?: { status: string; errors_total_count?: number; errors?: { id?: string; message: string }[] }[] };

/** Envía el catálogo completo a Meta: crea o actualiza todo y borra lo que ya no está en la tienda. */
export async function syncMetaCatalog(): Promise<SyncResult> {
  if (!metaCatalogEnabled()) throw new Error("Faltan META_CATALOG_ID o META_ADS_TOKEN.");
  const { items, problems } = await buildCatalogItems();
  // Protección: si la tienda no devolvió productos (error de lectura), no se borra nada en Meta.
  if (!items.length) throw new Error("La tienda no devolvió productos; no se envió nada para no vaciar el catálogo de Meta.");

  const current = await metaRetailerIds();
  const keep = new Set(items.map((i) => i.id));
  const toDelete = current.filter((id) => !keep.has(id));

  const requests = [
    ...items.map((data) => ({ method: "UPDATE", data })),
    ...toDelete.map((id) => ({ method: "DELETE", data: { id } })),
  ];
  const handles: string[] = [];
  for (let i = 0; i < requests.length; i += 4000) {
    const res = await graph<{ handles?: string[] }>(`${catalogId()}/items_batch`, {
      method: "POST",
      body: { item_type: "PRODUCT_ITEM", requests: requests.slice(i, i + 4000) },
    });
    handles.push(...(res.handles ?? []));
  }

  // Meta procesa el lote en segundo plano: se consulta una vez después de unos segundos.
  let estado = "in_progress";
  const errores: string[] = [];
  if (handles[0]) {
    await new Promise((r) => setTimeout(r, 4000));
    try {
      const st = await graph<BatchStatus>(`${catalogId()}/check_batch_request_status`, { params: { handle: handles[0] } });
      const d = st.data?.[0];
      if (d) {
        estado = d.status;
        for (const e of d.errors ?? []) errores.push(`${e.id ? `${e.id}: ` : ""}${e.message}`);
      }
    } catch {
      // el estado es informativo; el lote ya quedó enviado
    }
  }
  return { enviados: items.length, borrados: toDelete.length, problemas: problems, estado, errores: errores.slice(0, 20) };
}

/**
 * Después de guardar el catálogo en /admin: envía los cambios a Meta sin hacer esperar al operador.
 * Un fallo solo queda en el log (y se puede reintentar con «Sincronizar ahora»).
 */
export function syncMetaCatalogLater() {
  if (!metaCatalogEnabled()) return;
  after(async () => {
    try {
      const r = await syncMetaCatalog();
      console.log(`[meta] Catálogo sincronizado: ${r.enviados} enviados, ${r.borrados} borrados, ${r.problemas.length} con problemas (${r.estado}).`);
    } catch (error) {
      console.error("[meta] No se pudo sincronizar el catálogo:", error instanceof Error ? error.message : error);
    }
  });
}
