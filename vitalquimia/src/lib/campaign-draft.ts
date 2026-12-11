// Borradores de campaña (spec 003): lógica pura, sin AWS, Meta ni React, para poder probarla.
// - normalizeDraft: lo que manda el navegador se limpia; precios, nombres y fotos NUNCA vienen de ahí (CA-3).
// - reviewDraft: revisión que bloquea la publicación (stock, foto, visible, catálogo de Meta, configuración) (CA-6).
// - *Body: los cuerpos exactos que se envían a la API de Marketing; todo en PAUSED y con url_tags (CA-7, CA-11).
// - nextStep: el primer paso de la publicación que todavía no tiene id guardado (reanudación sin duplicar, CA-8).

/** Parámetros de URL de cada anuncio: Meta reemplaza las llaves con los datos reales. Son los que lee la atribución. */
export const URL_TAGS =
  "utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}&utm_id={{campaign.id}}";

export const MIN_DAILY_BUDGET = 5_000;
export const DEFAULT_MAX_DAILY_BUDGET = 300_000;
export const MAX_PRODUCTS = 10;

/** Tope de presupuesto diario por campaña desde la tienda (COP). */
export const maxDailyBudget = (env: string | undefined = process.env.META_MAX_DAILY_BUDGET) => Number(env) || DEFAULT_MAX_DAILY_BUDGET;
export const LIMITS = { nombre: 120, texto: 2000, titular: 255, descripcion: 255 } as const;

export type Objetivo = "ventas" | "catalogo";
export type Evento = "INITIATE_CHECKOUT" | "PURCHASE";
export type Genero = "todos" | "mujeres" | "hombres";
export type Boton = "SHOP_NOW" | "BUY_NOW" | "LEARN_MORE";

export const OBJETIVO_LABEL: Record<Objetivo, string> = {
  ventas: "Ventas (imagen o carrusel de productos elegidos)",
  catalogo: "Catálogo Advantage+ (anuncios dinámicos)",
};
export const EVENTO_LABEL: Record<Evento, string> = {
  INITIATE_CHECKOUT: "Inicio de compra (pedido enviado)",
  PURCHASE: "Compra (pedido confirmado)",
};
export const BOTON_LABEL: Record<Boton, string> = { SHOP_NOW: "Comprar", BUY_NOW: "Comprar ya", LEARN_MORE: "Más información" };
export const GENERO_LABEL: Record<Genero, string> = { todos: "Todos", mujeres: "Mujeres", hombres: "Hombres" };

export type DraftData = {
  nombre: string;
  objetivo: Objetivo;
  evento: Evento;
  /** COP por día, a nivel de campaña. */
  presupuestoDiario: number;
  /** AAAA-MM-DD o null (empieza al activar). */
  inicio: string | null;
  fin: string | null;
  edadMin: number;
  edadMax: number;
  genero: Genero;
  advantage: boolean;
  /** SKUs `slug/variante`, en el orden del carrusel. */
  skus: string[];
  texto: string;
  titular: string;
  descripcion: string;
  boton: Boton;
};

export type DraftState = "borrador" | "publicando" | "incompleta" | "publicada" | "descartada";

export const STATE_LABEL: Record<DraftState, { icon: string; word: string }> = {
  borrador: { icon: "✎", word: "Borrador" },
  publicando: { icon: "…", word: "Publicando" },
  incompleta: { icon: "⚠", word: "Publicación incompleta" },
  publicada: { icon: "✓", word: "Publicada en Meta" },
  descartada: { icon: "✕", word: "Descartada" },
};

/** Ids de Meta guardados paso a paso. */
export type MetaIds = {
  imagenes?: Record<string, string>;
  productSetId?: string;
  campaignId?: string;
  adsetId?: string;
  creativeId?: string;
  adId?: string;
};

export const emptyDraft = (): DraftData => ({
  nombre: "",
  objetivo: "ventas",
  evento: "INITIATE_CHECKOUT",
  presupuestoDiario: 20_000,
  inicio: null,
  fin: null,
  edadMin: 18,
  edadMax: 65,
  genero: "todos",
  advantage: true,
  skus: [],
  texto: "",
  titular: "",
  descripcion: "",
  boton: "SHOP_NOW",
});

const SKU = /^[a-z0-9-]+\/[a-z0-9-]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : "");
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const int = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : fallback);
const day = (v: unknown) => (typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? v : null);

/**
 * Limpia el borrador que manda el navegador. Solo se aceptan los campos de `DraftData`: cualquier precio, nombre o foto
 * que venga del navegador se descarta (el servidor los lee del catálogo al revisar y al publicar).
 */
export function normalizeDraft(raw: unknown, maxDaily: number): { ok: true; datos: DraftData } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const base = emptyDraft();
  const presupuestoDiario = int(r.presupuestoDiario, NaN);
  if (!Number.isFinite(presupuestoDiario)) return { ok: false, error: "Escribe el presupuesto diario." };
  const budget = budgetProblem(presupuestoDiario, maxDaily);
  if (budget) return { ok: false, error: budget };

  const skus = Array.isArray(r.skus) ? [...new Set(r.skus.filter((s): s is string => typeof s === "string" && SKU.test(s)))] : [];
  if (skus.length > MAX_PRODUCTS) return { ok: false, error: `Máximo ${MAX_PRODUCTS} presentaciones por campaña.` };

  let edadMin = Math.min(65, Math.max(18, int(r.edadMin, base.edadMin)));
  let edadMax = Math.min(65, Math.max(18, int(r.edadMax, base.edadMax)));
  if (edadMin > edadMax) [edadMin, edadMax] = [edadMax, edadMin];

  const inicio = day(r.inicio);
  const fin = day(r.fin);
  if (inicio && fin && fin < inicio) return { ok: false, error: "La fecha de fin es anterior a la de inicio." };

  return {
    ok: true,
    datos: {
      nombre: text(r.nombre, LIMITS.nombre),
      objetivo: oneOf(r.objetivo, ["ventas", "catalogo"] as const, base.objetivo),
      evento: oneOf(r.evento, ["INITIATE_CHECKOUT", "PURCHASE"] as const, base.evento),
      presupuestoDiario,
      inicio,
      fin,
      edadMin,
      edadMax,
      genero: oneOf(r.genero, ["todos", "mujeres", "hombres"] as const, base.genero),
      advantage: r.advantage === undefined ? base.advantage : Boolean(r.advantage),
      skus,
      texto: text(r.texto, LIMITS.texto),
      titular: text(r.titular, LIMITS.titular),
      descripcion: text(r.descripcion, LIMITS.descripcion),
      boton: oneOf(r.boton, ["SHOP_NOW", "BUY_NOW", "LEARN_MORE"] as const, base.boton),
    },
  };
}

const cop = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;

/** Presupuesto diario fuera de rango → mensaje con el límite (CA-4). */
export function budgetProblem(value: number, maxDaily: number): string | null {
  if (!Number.isFinite(value)) return "Escribe el presupuesto diario.";
  if (value < MIN_DAILY_BUDGET) return `El mínimo es ${cop(MIN_DAILY_BUDGET)} diarios.`;
  if (value > maxDaily) return `El tope desde la tienda es ${cop(maxDaily)} diarios (META_MAX_DAILY_BUDGET).`;
  return null;
}

/** Lo que el servidor sabe de cada presentación visible (leído del catálogo, con el stock aplicado). */
export type CatalogEntry = {
  sku: string;
  slug: string;
  nombre: string;
  precio: number;
  /** Foto original de la tienda (si falta, no se puede pautar). */
  foto?: string;
  agotado: boolean;
};

export type ReviewContext = {
  catalog: Map<string, CatalogEntry>;
  /** Unidades por SKU controlado; un SKU ausente está *sin control*. null = el stock no está activo. */
  stock: Map<string, number> | null;
  /** Ids del catálogo de Meta; null = no se pudo consultar. */
  metaIds: Set<string> | null;
  maxDaily: number;
  config: { cuenta: boolean; pagina: boolean; pixel: boolean; catalogo: boolean; instagram?: boolean };
};

export type ReviewItem = { nivel: "bloquea" | "advierte"; texto: string; sku?: string };

/** Revisión antes de publicar y antes de activar: si hay algún «bloquea», no se puede (CA-6, CA-10, CA-12). */
export function reviewDraft(d: DraftData, ctx: ReviewContext, today?: string): ReviewItem[] {
  const out: ReviewItem[] = [];
  const block = (texto: string, sku?: string) => out.push({ nivel: "bloquea", texto, sku });
  const warn = (texto: string, sku?: string) => out.push({ nivel: "advierte", texto, sku });

  if (!ctx.config.cuenta) block("Falta la cuenta publicitaria (META_AD_ACCOUNT_ID y META_ADS_TOKEN).");
  if (!ctx.config.pagina) block("Falta la página de Facebook (META_PAGE_ID).");
  if (!ctx.config.pixel) block("Falta el Píxel de Meta.");
  if (d.objetivo === "catalogo" && !ctx.config.catalogo) block("Falta el catálogo de Meta (META_CATALOG_ID).");
  if (ctx.config.instagram === false) {
    warn("Sin cuenta de Instagram (META_INSTAGRAM_ID): el anuncio sale solo en Facebook; Instagram y Threads no lo muestran.");
  }

  if (!d.nombre) block("Ponle un nombre a la campaña.");
  const budget = budgetProblem(d.presupuestoDiario, ctx.maxDaily);
  if (budget) block(budget);
  if (d.inicio && d.fin && d.fin < d.inicio) block("La fecha de fin es anterior a la de inicio.");
  if (today && d.fin && d.fin < today) block("La fecha de fin ya pasó.");
  if (today && d.inicio && d.inicio < today) warn("La fecha de inicio ya pasó: la campaña empezará al activarla.");

  if (!d.skus.length) block("Elige al menos una presentación.");
  if (!d.texto) block("Escribe el texto principal del anuncio.");
  if (d.objetivo === "ventas" && !d.titular) block("Escribe el titular del anuncio.");
  if (d.texto.length > 125) warn("El texto principal pasa de 125 caracteres: Meta lo corta con «Ver más».");
  if (d.titular.length > 40) warn("El titular pasa de 40 caracteres: en celular puede verse cortado.");
  if (d.advantage && (d.edadMax < 65 || d.edadMin > 25 || d.genero !== "todos")) {
    warn("Con el público Advantage+, Meta toma la edad y el género como sugerencias, no como límites.");
  }

  for (const sku of d.skus) {
    const e = ctx.catalog.get(sku);
    if (!e) {
      block(`${sku}: no está visible en la tienda.`, sku);
      continue;
    }
    if (e.agotado) block(`${e.nombre}: está agotada.`, sku);
    if (!e.foto) block(`${e.nombre}: no tiene foto.`, sku);
    if (ctx.stock && !ctx.stock.has(sku)) warn(`${e.nombre}: sin control de stock (se vende sin límite).`, sku);
    if (d.objetivo === "catalogo") {
      if (ctx.metaIds === null) warn("No se pudo consultar el catálogo de Meta; sincronízalo antes de publicar.");
      else if (!ctx.metaIds.has(sku)) block(`${e.nombre}: no está en el catálogo de Meta (usa «Sincronizar ahora»).`, sku);
    }
  }
  // El aviso de «no se pudo consultar» una sola vez.
  return out.filter((x, i) => out.findIndex((y) => y.texto === x.texto) === i);
}

export const blocks = (items: ReviewItem[]) => items.some((i) => i.nivel === "bloquea");

// ───────────────────────── Cuerpos para la API de Marketing ─────────────────────────

export type PublishContext = {
  /** Id corto del borrador, va en el nombre de cada objeto para encontrarlo en Meta. */
  ref: string;
  pageId: string;
  instagramId?: string;
  pixelId: string;
  catalogId: string;
  siteUrl: string;
  /** Unidad mínima de la moneda de la cuenta (COP = 1). */
  budgetFactor: number;
  catalog: Map<string, CatalogEntry>;
};

const named = (d: DraftData, ctx: PublishContext, part?: string) => [d.nombre, part, ctx.ref].filter(Boolean).join(" · ").slice(0, 250);
const productUrl = (ctx: PublishContext, e: CatalogEntry) => `${ctx.siteUrl}/producto/${encodeURIComponent(e.slug)}`;
// Las fechas del borrador son de Colombia (UTC−5, sin horario de verano).
const startOf = (day: string) => `${day}T00:00:00-0500`;
const endOf = (day: string) => `${day}T23:59:00-0500`;

export function productSetBody(d: DraftData, ctx: PublishContext) {
  return { name: named(d, ctx, "Productos"), filter: JSON.stringify({ retailer_id: { is_any: d.skus } }) };
}

export function campaignBody(d: DraftData, ctx: PublishContext) {
  return {
    name: named(d, ctx),
    objective: "OUTCOME_SALES",
    status: "PAUSED",
    special_ad_categories: [],
    buying_type: "AUCTION",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    daily_budget: Math.round(d.presupuestoDiario * ctx.budgetFactor),
    ...(d.objetivo === "catalogo" ? { promoted_object: { product_catalog_id: ctx.catalogId } } : {}),
  };
}

export function targetingOf(d: DraftData) {
  // Con Advantage+ Meta exige edad máxima 65 y mínima ≤ 25; el resto lo toma como sugerencia.
  const ageMin = d.advantage ? Math.min(d.edadMin, 25) : d.edadMin;
  const ageMax = d.advantage ? 65 : d.edadMax;
  return {
    geo_locations: { countries: ["CO"] },
    age_min: ageMin,
    age_max: ageMax,
    ...(d.genero === "todos" ? {} : { genders: [d.genero === "hombres" ? 1 : 2] }),
    targeting_automation: { advantage_audience: d.advantage ? 1 : 0 },
  };
}

export function adsetBody(d: DraftData, ctx: PublishContext, ids: { campaignId: string; productSetId?: string }) {
  return {
    name: named(d, ctx, "Conjunto"),
    campaign_id: ids.campaignId,
    status: "PAUSED",
    billing_event: "IMPRESSIONS",
    optimization_goal: "OFFSITE_CONVERSIONS",
    promoted_object:
      d.objetivo === "catalogo"
        ? { product_set_id: ids.productSetId, custom_event_type: d.evento }
        : { pixel_id: ctx.pixelId, custom_event_type: d.evento },
    targeting: targetingOf(d),
    ...(d.inicio ? { start_time: startOf(d.inicio) } : {}),
    ...(d.fin ? { end_time: endOf(d.fin) } : {}),
  };
}

const price = (n: number) => `$${n.toLocaleString("es-CO")}`;

export function creativeBody(d: DraftData, ctx: PublishContext, ids: { imagenes?: Record<string, string>; productSetId?: string }) {
  const actor = { page_id: ctx.pageId, ...(ctx.instagramId ? { instagram_user_id: ctx.instagramId } : {}) };
  const base = { name: named(d, ctx, "Creativo"), url_tags: URL_TAGS };
  if (d.objetivo === "catalogo") {
    return {
      ...base,
      product_set_id: ids.productSetId,
      object_story_spec: {
        ...actor,
        template_data: {
          link: `${ctx.siteUrl}/tienda`,
          message: d.texto,
          name: "{{product.name}}",
          description: "{{product.price}}",
          call_to_action: { type: d.boton },
          multi_share_end_card: false,
        },
      },
    };
  }
  const entries = d.skus.map((sku) => {
    const e = ctx.catalog.get(sku);
    const hash = ids.imagenes?.[sku];
    if (!e || !hash) throw new Error(`Falta la foto subida de ${sku}.`);
    return { e, hash };
  });
  if (entries.length === 1) {
    const { e, hash } = entries[0];
    const link = productUrl(ctx, e);
    return {
      ...base,
      object_story_spec: {
        ...actor,
        link_data: {
          link,
          message: d.texto,
          name: d.titular,
          ...(d.descripcion ? { description: d.descripcion } : {}),
          image_hash: hash,
          call_to_action: { type: d.boton, value: { link } },
        },
      },
    };
  }
  return {
    ...base,
    object_story_spec: {
      ...actor,
      link_data: {
        link: `${ctx.siteUrl}/tienda`,
        message: d.texto,
        name: d.titular,
        multi_share_optimized: true,
        multi_share_end_card: false,
        child_attachments: entries.map(({ e, hash }) => ({
          link: productUrl(ctx, e),
          image_hash: hash,
          name: e.nombre.slice(0, 255),
          description: price(e.precio),
          call_to_action: { type: d.boton, value: { link: productUrl(ctx, e) } },
        })),
      },
    },
  };
}

export function adBody(d: DraftData, ctx: PublishContext, ids: { adsetId: string; creativeId: string }) {
  return { name: named(d, ctx, "Anuncio"), adset_id: ids.adsetId, creative: { creative_id: ids.creativeId }, status: "PAUSED" };
}

export type Step = "imagenes" | "productSet" | "campaign" | "adset" | "creative" | "ad";

/** Pasos de la publicación en orden; los que ya tienen id guardado se saltan (CA-8). */
export function stepsFor(d: DraftData): Step[] {
  return d.objetivo === "catalogo" ? ["productSet", "campaign", "adset", "creative", "ad"] : ["imagenes", "campaign", "adset", "creative", "ad"];
}

export function stepDone(step: Step, d: DraftData, m: MetaIds): boolean {
  switch (step) {
    case "imagenes":
      return d.skus.every((s) => m.imagenes?.[s]);
    case "productSet":
      return Boolean(m.productSetId);
    case "campaign":
      return Boolean(m.campaignId);
    case "adset":
      return Boolean(m.adsetId);
    case "creative":
      return Boolean(m.creativeId);
    case "ad":
      return Boolean(m.adId);
  }
}

export function nextStep(d: DraftData, m: MetaIds): Step | null {
  return stepsFor(d).find((s) => !stepDone(s, d, m)) ?? null;
}

export const STEP_LABEL: Record<Step, string> = {
  imagenes: "subir las fotos",
  productSet: "crear el conjunto de productos",
  campaign: "crear la campaña",
  adset: "crear el conjunto de anuncios",
  creative: "crear el creativo",
  ad: "crear el anuncio",
};

/** ROAS mínimo para no perder: 1 ÷ margen bruto (0–1). null si el margen no está definido. */
export function breakEvenRoas(margen: number | null): number | null {
  return margen && margen > 0 && margen < 1 ? 1 / margen : null;
}
