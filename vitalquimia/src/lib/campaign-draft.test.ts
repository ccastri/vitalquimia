import { describe, expect, it } from "vitest";
import {
  adBody,
  adsetBody,
  blocks,
  breakEvenRoas,
  campaignBody,
  creativeBody,
  emptyDraft,
  nextStep,
  normalizeDraft,
  productSetBody,
  reviewDraft,
  URL_TAGS,
  type CatalogEntry,
  type DraftData,
  type PublishContext,
  type ReviewContext,
} from "./campaign-draft";

// Spec 003 · Constructor de campañas. Cada prueba nombra el criterio que cubre. Datos inventados.

const entry = (sku: string, extra: Partial<CatalogEntry> = {}): CatalogEntry => ({
  sku,
  slug: sku.split("/")[0],
  nombre: `Perfume ${sku}`,
  precio: 120_000,
  foto: "https://cdn.example.com/a.webp",
  agotado: false,
  ...extra,
});

const catalog = new Map(["uno/100-ml", "dos/60-ml", "tres/100-ml"].map((s) => [s, entry(s)]));

const draft = (extra: Partial<DraftData> = {}): DraftData => ({
  ...emptyDraft(),
  nombre: "VENTAS_DAMA_202612",
  skus: ["uno/100-ml"],
  texto: "Perfumes árabes originales",
  titular: "Envío a toda Colombia",
  ...extra,
});

const reviewCtx = (extra: Partial<ReviewContext> = {}): ReviewContext => ({
  catalog,
  stock: new Map([["uno/100-ml", 4]]),
  metaIds: new Set(catalog.keys()),
  maxDaily: 300_000,
  config: { cuenta: true, pagina: true, pixel: true, catalogo: true },
  ...extra,
});

const pubCtx: PublishContext = {
  ref: "abc123",
  pageId: "111",
  pixelId: "222",
  catalogId: "333",
  siteUrl: "https://tienda.example.com",
  budgetFactor: 1,
  catalog,
};

describe("normalizeDraft", () => {
  it("CA-3: descarta precio, nombre y foto que mande el navegador", () => {
    const r = normalizeDraft({ ...draft(), precio: 1, foto: "http://malo", catalogo: [{ precio: 1 }] }, 300_000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.datos).sort()).toEqual(Object.keys(emptyDraft()).sort());
  });
  it("CA-3: limpia SKU no válidos y repetidos", () => {
    const r = normalizeDraft({ ...draft(), skus: ["uno/100-ml", "uno/100-ml", "<script>", 7] }, 300_000);
    expect(r.ok && r.datos.skus).toEqual(["uno/100-ml"]);
  });
  it("CA-4: rechaza presupuesto bajo el mínimo o sobre el tope, con el límite en el mensaje", () => {
    const low = normalizeDraft({ ...draft(), presupuestoDiario: 1000 }, 300_000);
    const high = normalizeDraft({ ...draft(), presupuestoDiario: 400_000 }, 300_000);
    expect(low.ok).toBe(false);
    expect(high.ok).toBe(false);
    if (!high.ok) expect(high.error).toContain("300.000");
  });
  it("valida fechas y ordena el rango de edad", () => {
    expect(normalizeDraft({ ...draft(), inicio: "2027-01-10", fin: "2027-01-01" }, 300_000).ok).toBe(false);
    const r = normalizeDraft({ ...draft(), edadMin: 50, edadMax: 20 }, 300_000);
    expect(r.ok && [r.datos.edadMin, r.datos.edadMax]).toEqual([20, 50]);
  });
});

describe("reviewDraft", () => {
  it("un borrador completo con stock no bloquea", () => {
    expect(blocks(reviewDraft(draft(), reviewCtx()))).toBe(false);
  });
  it("CA-6: agotada, oculta o sin foto bloquea con su motivo", () => {
    const ctx = reviewCtx({
      catalog: new Map([
        ["uno/100-ml", entry("uno/100-ml", { agotado: true })],
        ["dos/60-ml", entry("dos/60-ml", { foto: undefined })],
      ]),
    });
    const items = reviewDraft(draft({ skus: ["uno/100-ml", "dos/60-ml", "oculto/50-ml"] }), ctx);
    const texts = items.filter((i) => i.nivel === "bloquea").map((i) => i.texto);
    expect(texts.some((t) => t.includes("agotada"))).toBe(true);
    expect(texts.some((t) => t.includes("no tiene foto"))).toBe(true);
    expect(texts.some((t) => t.includes("no está visible"))).toBe(true);
  });
  it("CA-6: sin control de stock advierte, no bloquea", () => {
    const items = reviewDraft(draft({ skus: ["dos/60-ml"] }), reviewCtx());
    expect(items.some((i) => i.nivel === "advierte" && i.texto.includes("sin control"))).toBe(true);
    expect(blocks(items)).toBe(false);
  });
  it("CA-6: en catálogo Advantage+, lo que no está en Meta bloquea", () => {
    const items = reviewDraft(draft({ objetivo: "catalogo" }), reviewCtx({ metaIds: new Set() }));
    expect(items.some((i) => i.nivel === "bloquea" && i.texto.includes("catálogo de Meta"))).toBe(true);
  });
  it("CA-12: sin página configurada bloquea", () => {
    const items = reviewDraft(draft(), reviewCtx({ config: { cuenta: true, pagina: false, pixel: true, catalogo: true } }));
    expect(items.some((i) => i.texto.includes("META_PAGE_ID"))).toBe(true);
  });
  it("sin Instagram advierte que no sale en Instagram ni Threads, sin bloquear", () => {
    const items = reviewDraft(draft(), reviewCtx({ config: { cuenta: true, pagina: true, pixel: true, catalogo: true, instagram: false } }));
    expect(items.some((i) => i.nivel === "advierte" && i.texto.includes("Threads"))).toBe(true);
    expect(blocks(items)).toBe(false);
  });
  it("CA-4: presupuesto sobre el tope bloquea también en la revisión", () => {
    expect(blocks(reviewDraft(draft({ presupuestoDiario: 500_000 }), reviewCtx()))).toBe(true);
  });
});

describe("cuerpos para Meta", () => {
  it("CA-7: todo se crea en pausa", () => {
    const d = draft();
    expect(campaignBody(d, pubCtx).status).toBe("PAUSED");
    expect(adsetBody(d, pubCtx, { campaignId: "c" }).status).toBe("PAUSED");
    expect(adBody(d, pubCtx, { adsetId: "a", creativeId: "k" }).status).toBe("PAUSED");
  });
  it("CA-7: el creativo lleva los parámetros de URL y la URL del producto", () => {
    const c = creativeBody(draft(), pubCtx, { imagenes: { "uno/100-ml": "h1" } });
    expect(c.url_tags).toBe(URL_TAGS);
    expect(JSON.stringify(c)).toContain("https://tienda.example.com/producto/uno");
  });
  it("CA-7: con varias presentaciones arma un carrusel con el precio del catálogo", () => {
    const c = creativeBody(draft({ skus: ["uno/100-ml", "dos/60-ml"] }), pubCtx, { imagenes: { "uno/100-ml": "h1", "dos/60-ml": "h2" } });
    const children = (c.object_story_spec as { link_data: { child_attachments: { description: string }[] } }).link_data.child_attachments;
    expect(children).toHaveLength(2);
    expect(children[0].description).toContain("120.000");
  });
  it("CA-11: usa solo la página y el píxel configurados", () => {
    const c = creativeBody(draft(), pubCtx, { imagenes: { "uno/100-ml": "h1" } });
    expect((c.object_story_spec as { page_id: string }).page_id).toBe("111");
    expect(adsetBody(draft(), pubCtx, { campaignId: "c" }).promoted_object).toEqual({ pixel_id: "222", custom_event_type: "INITIATE_CHECKOUT" });
  });
  it("catálogo Advantage+: conjunto de productos por SKU y campaña con el catálogo", () => {
    const d = draft({ objetivo: "catalogo", skus: ["uno/100-ml", "dos/60-ml"] });
    expect(JSON.parse(productSetBody(d, pubCtx).filter)).toEqual({ retailer_id: { is_any: ["uno/100-ml", "dos/60-ml"] } });
    expect(campaignBody(d, pubCtx).promoted_object).toEqual({ product_catalog_id: "333" });
    expect(adsetBody(d, pubCtx, { campaignId: "c", productSetId: "ps" }).promoted_object).toEqual({ product_set_id: "ps", custom_event_type: "INITIATE_CHECKOUT" });
  });
  it("presupuesto en la unidad mínima de la moneda", () => {
    expect(campaignBody(draft({ presupuestoDiario: 20_000 }), { ...pubCtx, budgetFactor: 100 }).daily_budget).toBe(2_000_000);
  });
  it("Advantage+ fuerza edad máxima 65", () => {
    const t = adsetBody(draft({ edadMin: 30, edadMax: 45 }), pubCtx, { campaignId: "c" }).targeting;
    expect([t.age_min, t.age_max]).toEqual([25, 65]);
    const manual = adsetBody(draft({ edadMin: 30, edadMax: 45, advantage: false }), pubCtx, { campaignId: "c" }).targeting;
    expect([manual.age_min, manual.age_max]).toEqual([30, 45]);
  });
});

describe("nextStep", () => {
  it("CA-8: salta lo ya creado y continúa donde falló", () => {
    const d = draft();
    expect(nextStep(d, {})).toBe("imagenes");
    expect(nextStep(d, { imagenes: { "uno/100-ml": "h" }, campaignId: "1" })).toBe("adset");
    expect(nextStep(d, { imagenes: { "uno/100-ml": "h" }, campaignId: "1", adsetId: "2", creativeId: "3", adId: "4" })).toBeNull();
  });
  it("CA-8: en catálogo no sube fotos", () => {
    expect(nextStep(draft({ objetivo: "catalogo" }), {})).toBe("productSet");
  });
});

describe("breakEvenRoas", () => {
  it("1 ÷ margen, y null si el margen no está definido", () => {
    expect(breakEvenRoas(0.4)).toBeCloseTo(2.5);
    expect(breakEvenRoas(null)).toBeNull();
  });
});
