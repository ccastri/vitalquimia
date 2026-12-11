// Publicación de borradores en Meta (spec 003, ADR 0008). Todo se crea en PAUSED; cada id se guarda apenas Meta lo
// devuelve, y un reintento continúa desde el primer paso sin id (CA-7, CA-8). Solo se usa la cuenta META_AD_ACCOUNT_ID,
// la página META_PAGE_ID, el Píxel y el catálogo configurados (CA-11): el navegador nunca manda ids de Meta.
import "server-only";
import {
  adBody,
  maxDailyBudget,
  reviewDraft,
  type ReviewItem,
  adsetBody,
  campaignBody,
  creativeBody,
  nextStep,
  productSetBody,
  STEP_LABEL,
  type CatalogEntry,
  type DraftData,
  type MetaIds,
  type PublishContext,
} from "./campaign-draft";
import { finishPublish, saveMetaId, type DraftRecord } from "./campaign-drafts";
import { adAccountId, adsEnabled, catalogId, graph, instagramId, MetaApiError, pageId, pixelId, siteUrl } from "./meta";
import { budgetFactor, getAccount } from "./meta-ads";
import { freshProducts, jpgFor, metaRetailerIds } from "./meta-catalog";
import type { Product, Variant } from "./products";
import { skuOf } from "./stock-shared";

export type ServerCatalog = {
  entries: Map<string, CatalogEntry>;
  refs: Map<string, { p: Product; v: Variant }>;
  /** Unidades de los SKU controlados; null si el stock no está activo. */
  units: Map<string, number> | null;
};

/** Catálogo leído en el servidor (S3 con el stock aplicado): lo único que decide precio, nombre, foto y agotado (CA-3). */
export async function serverCatalog(): Promise<ServerCatalog> {
  const { products, units } = await freshProducts();
  const entries = new Map<string, CatalogEntry>();
  const refs = new Map<string, { p: Product; v: Variant }>();
  for (const p of products) {
    for (const v of p.variants) {
      const sku = skuOf(p.slug, v.id);
      entries.set(sku, {
        sku,
        slug: p.slug,
        nombre: [p.name, v.label !== "Único" ? v.label : null].filter(Boolean).join(" · "),
        precio: v.price,
        foto: v.image,
        agotado: Boolean(v.soldOut),
      });
      refs.set(sku, { p, v });
    }
  }
  return { entries, refs, units: process.env.PEDIDOS_TABLE ? units : null };
}

/** Ids del catálogo de Meta, o null si no se pudo consultar. */
export async function metaCatalogIds(): Promise<Set<string> | null> {
  if (!catalogId()) return null;
  try {
    return new Set(await metaRetailerIds());
  } catch {
    return null;
  }
}

export async function publishContext(ref: string, catalog: ServerCatalog): Promise<PublishContext> {
  const account = await getAccount();
  return {
    ref,
    pageId: pageId(),
    instagramId: instagramId(),
    pixelId: pixelId(),
    catalogId: catalogId(),
    siteUrl: siteUrl(),
    budgetFactor: budgetFactor(account.moneda),
    catalog: catalog.entries,
  };
}

/** Sube la foto JPG del catálogo (la misma que usa Meta en el catálogo) y devuelve su hash. */
async function uploadImage(sku: string, catalog: ServerCatalog): Promise<string> {
  const ref = catalog.refs.get(sku);
  if (!ref?.v.image) throw new Error(`${sku} no tiene foto.`);
  const url = await jpgFor(ref.p, ref.v);
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`No se pudo leer la foto de ${sku} (HTTP ${res.status}).`);
  const bytes = Buffer.from(await res.arrayBuffer()).toString("base64");
  const out = await graph<{ images?: Record<string, { hash: string }> }>(`${adAccountId()}/adimages`, { method: "POST", body: { bytes } });
  const hash = Object.values(out.images ?? {})[0]?.hash;
  if (!hash) throw new Error(`Meta no devolvió el hash de la foto de ${sku}.`);
  return hash;
}

const post = (path: string, body: unknown) => graph<{ id: string }>(path, { method: "POST", body }).then((r) => r.id);

/**
 * Ejecuta los pasos que faltan. El borrador ya tiene el bloqueo «publicando». Al terminar queda «publicada»,
 * o «incompleta» con el error (los ids creados quedan guardados y en pausa).
 */
export async function runPublish(draft: DraftRecord, catalog: ServerCatalog): Promise<{ ok: true; meta: MetaIds } | { ok: false; error: string; meta: MetaIds }> {
  const d: DraftData = draft.datos;
  const meta: MetaIds = { ...draft.meta, imagenes: { ...(draft.meta.imagenes ?? {}) } };
  const ref = draft.id.slice(0, 8);
  let step = nextStep(d, meta);
  try {
    const ctx = await publishContext(ref, catalog);
    const account = adAccountId();
    while (step) {
      switch (step) {
        case "imagenes":
          for (const sku of d.skus) {
            if (meta.imagenes![sku]) continue;
            const hash = await uploadImage(sku, catalog);
            meta.imagenes![sku] = hash;
            await saveMetaId(draft.id, { imagen: sku }, hash);
          }
          break;
        case "productSet":
          meta.productSetId = await post(`${ctx.catalogId}/product_sets`, productSetBody(d, ctx));
          await saveMetaId(draft.id, "productSetId", meta.productSetId);
          break;
        case "campaign":
          meta.campaignId = await post(`${account}/campaigns`, campaignBody(d, ctx));
          await saveMetaId(draft.id, "campaignId", meta.campaignId);
          break;
        case "adset":
          meta.adsetId = await post(`${account}/adsets`, adsetBody(d, ctx, { campaignId: meta.campaignId!, productSetId: meta.productSetId }));
          await saveMetaId(draft.id, "adsetId", meta.adsetId);
          break;
        case "creative":
          meta.creativeId = await post(`${account}/adcreatives`, creativeBody(d, ctx, meta));
          await saveMetaId(draft.id, "creativeId", meta.creativeId);
          break;
        case "ad":
          meta.adId = await post(`${account}/ads`, adBody(d, ctx, { adsetId: meta.adsetId!, creativeId: meta.creativeId! }));
          await saveMetaId(draft.id, "adId", meta.adId);
          break;
      }
      step = nextStep(d, meta);
    }
    await finishPublish(draft.id, true);
    return { ok: true, meta };
  } catch (error) {
    const reason = error instanceof MetaApiError ? `Meta respondió: ${error.message}` : error instanceof Error ? error.message : String(error);
    const msg = step ? `No se pudo ${STEP_LABEL[step]}. ${reason}` : reason;
    await finishPublish(draft.id, false, msg).catch((e) => console.error("[campanas] No se pudo guardar el error:", e));
    return { ok: false, error: msg, meta };
  }
}

/** Cuerpos que se enviarían (simulación fuera de producción, CA-13). Las fotos aparecen como «(foto por subir)». */
export async function previewPayloads(draft: DraftRecord, catalog: ServerCatalog) {
  const d = draft.datos;
  const ctx: PublishContext = {
    ref: draft.id.slice(0, 8),
    pageId: pageId() || "(META_PAGE_ID)",
    instagramId: instagramId(),
    pixelId: pixelId(),
    catalogId: catalogId() || "(META_CATALOG_ID)",
    siteUrl: siteUrl(),
    budgetFactor: 1,
    catalog: catalog.entries,
  };
  const fake = { ...draft.meta, imagenes: Object.fromEntries(d.skus.map((s) => [s, draft.meta.imagenes?.[s] ?? "(foto por subir)"])) };
  return {
    ...(d.objetivo === "catalogo" ? { conjuntoDeProductos: productSetBody(d, ctx) } : {}),
    campana: campaignBody(d, ctx),
    conjunto: adsetBody(d, ctx, { campaignId: "(id de la campaña)", productSetId: "(id del conjunto de productos)" }),
    creativo: creativeBody(d, ctx, { ...fake, productSetId: "(id del conjunto de productos)" }),
    anuncio: adBody(d, ctx, { adsetId: "(id del conjunto)", creativeId: "(id del creativo)" }),
  };
}

type Owned = { account_id?: string; status?: string };

/** Activa anuncio, conjunto y campaña (en ese orden, para que nada quede activo a medias por encima). */
export async function activateInMeta(meta: MetaIds) {
  const ids = [meta.adId, meta.adsetId, meta.campaignId];
  if (ids.some((x) => !x)) throw new Error("La publicación no está completa.");
  const c = await graph<Owned>(meta.campaignId!, { params: { fields: "account_id,status" } });
  if (`act_${c.account_id}` !== adAccountId()) throw new Error("La campaña no es de esta cuenta publicitaria.");
  for (const id of ids) await graph(id!, { method: "POST", params: { status: "ACTIVE" } });
}

/** Archiva en Meta lo que se alcanzó a crear (al descartar un borrador con publicación incompleta). */
export async function archiveInMeta(meta: MetaIds) {
  if (!meta.campaignId) return;
  const c = await graph<Owned>(meta.campaignId, { params: { fields: "account_id" } });
  if (`act_${c.account_id}` !== adAccountId()) throw new Error("La campaña no es de esta cuenta publicitaria.");
  await graph(meta.campaignId, { method: "POST", params: { status: "ARCHIVED" } });
}

const bogotaDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(d);

/** Revisión con datos del servidor: catálogo, stock, catálogo de Meta y configuración (CA-6, CA-10, CA-12). */
export async function reviewWithServerData(d: DraftData): Promise<{ items: ReviewItem[]; catalog: ServerCatalog }> {
  const [catalog, metaIds] = await Promise.all([serverCatalog(), d.objetivo === "catalogo" ? metaCatalogIds() : Promise.resolve(null)]);
  const items = reviewDraft(
    d,
    {
      catalog: catalog.entries,
      stock: catalog.units,
      metaIds,
      maxDaily: maxDailyBudget(),
      config: { cuenta: adsEnabled(), pagina: Boolean(pageId()), pixel: Boolean(pixelId()), catalogo: Boolean(catalogId()), instagram: Boolean(instagramId()) },
    },
    bogotaDay(new Date()),
  );
  return { items, catalog };
}
