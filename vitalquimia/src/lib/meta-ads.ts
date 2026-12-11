// Campañas de Meta Ads desde /admin/campanas: métricas (API de Marketing → Insights) y cambios de
// estado y presupuesto. Las métricas se calculan aquí a partir de los totales (no se promedian
// promedios): CPM = gasto / impresiones × 1000, CTR y CPC sobre clics en el enlace, CPA y ROAS sobre
// las compras que Meta atribuye (ventana de la cuenta, por defecto 7 días clic / 1 día vista).
import "server-only";
import type { Estructura } from "./campaign-children";
import { adAccountId, graph } from "./meta";

export type Totals = {
  gasto: number;
  impresiones: number;
  alcance: number;
  clics: number;
  /** Clics en el enlace (van a la tienda); base de CTR y CPC. */
  clicsEnlace: number;
  checkouts: number;
  compras: number;
  valorCompras: number;
  conversaciones: number;
};

export type Metrics = Totals & {
  cpm: number | null;
  ctr: number | null;
  cpc: number | null;
  cpa: number | null;
  roas: number | null;
  frecuencia: number | null;
};

export type Campaign = {
  id: string;
  nombre: string;
  estado: "ACTIVE" | "PAUSED" | string;
  estadoReal: string;
  objetivo: string;
  /** Presupuesto diario en COP (null si el presupuesto está en los conjuntos de anuncios o es total). */
  presupuestoDiario: number | null;
  presupuestoTotal: number | null;
  metricas: Metrics;
  /** Estados de sus conjuntos y anuncios: Meta solo entrega si los tres niveles están encendidos. */
  estructura: Estructura;
};

/** Detalle de una campaña al abrirla en la tienda (spec 004). */
export type AnuncioDetalle = { id: string; nombre: string; status: string; efectivo: string; miniatura: string | null; metricas: Metrics };
export type ConjuntoDetalle = {
  id: string;
  nombre: string;
  status: string;
  efectivo: string;
  presupuestoDiario: number | null;
  presupuestoTotal: number | null;
  metricas: Metrics;
  anuncios: AnuncioDetalle[];
};
export type DayRow = { dia: string; gasto: number; compras: number; valorCompras: number };
export type Account = { nombre: string; moneda: string; estado: number; zona: string };

type Action = { action_type: string; value: string };
type InsightRow = {
  campaign_id?: string;
  campaign_name?: string;
  ad_id?: string;
  ad_name?: string;
  date_start?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  actions?: Action[];
  action_values?: Action[];
};

// Meta reporta la misma compra con varios nombres; se toma el primero que exista (sin sumar).
const PURCHASE = ["omni_purchase", "offsite_conversion.fb_pixel_purchase", "purchase"];
const CHECKOUT = ["omni_initiated_checkout", "offsite_conversion.fb_pixel_initiate_checkout", "initiate_checkout"];
const CHATS = ["onsite_conversion.messaging_conversation_started_7d"];

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pick = (list: Action[] | undefined, types: string[]) => {
  for (const t of types) {
    const hit = list?.find((a) => a.action_type === t);
    if (hit) return num(hit.value);
  }
  return 0;
};

const EMPTY: Totals = { gasto: 0, impresiones: 0, alcance: 0, clics: 0, clicsEnlace: 0, checkouts: 0, compras: 0, valorCompras: 0, conversaciones: 0 };

function totalsOf(r: InsightRow): Totals {
  return {
    gasto: num(r.spend),
    impresiones: num(r.impressions),
    alcance: num(r.reach),
    clics: num(r.clicks),
    clicsEnlace: num(r.inline_link_clicks),
    checkouts: pick(r.actions, CHECKOUT),
    compras: pick(r.actions, PURCHASE),
    valorCompras: pick(r.action_values, PURCHASE),
    conversaciones: pick(r.actions, CHATS),
  };
}

export function addTotals(a: Totals, b: Totals): Totals {
  const out = { ...a };
  for (const k of Object.keys(EMPTY) as (keyof Totals)[]) out[k] = a[k] + b[k];
  // El alcance no se suma entre campañas (la misma persona puede estar en varias): queda como cota superior.
  return out;
}

export function metricsOf(t: Totals): Metrics {
  const div = (a: number, b: number) => (b > 0 ? a / b : null);
  return {
    ...t,
    cpm: div(t.gasto * 1000, t.impresiones),
    ctr: div(t.clicsEnlace * 100, t.impresiones),
    cpc: div(t.gasto, t.clicsEnlace),
    cpa: div(t.gasto, t.compras),
    roas: div(t.valorCompras, t.gasto),
    frecuencia: div(t.impresiones, t.alcance),
  };
}

// Meta guarda los presupuestos en la unidad mínima de la moneda. Para el peso colombiano y otras
// monedas sin centavos en Meta la unidad es 1; para el resto, centavos (100).
const NO_CENTS = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);
export const budgetFactor = (currency: string) => (NO_CENTS.has(currency.toUpperCase()) ? 1 : 100);

const insightFields = "spend,impressions,reach,clicks,inline_link_clicks,actions,action_values";
const range = (since: string, until: string) => JSON.stringify({ since, until });

async function allPages<T>(path: string, params: Record<string, string | number>): Promise<T[]> {
  const out: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const res = await graph<{ data: T[]; paging?: { cursors?: { after?: string }; next?: string } }>(path, {
      params: { ...params, ...(after ? { after } : {}) },
    });
    out.push(...res.data);
    after = res.paging?.next ? res.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return out;
}

let monedaCache: Promise<string> | null = null;
/** Moneda de la cuenta (no cambia nunca): se lee una vez por instancia para ahorrar llamadas a Meta. */
export function accountCurrency(): Promise<string> {
  monedaCache ??= getAccount()
    .then((a) => a.moneda)
    .catch((e) => {
      monedaCache = null;
      throw e;
    });
  return monedaCache;
}

export async function getAccount(): Promise<Account> {
  const a = await graph<{ name: string; currency: string; account_status: number; timezone_name: string }>(adAccountId(), {
    params: { fields: "name,currency,account_status,timezone_name" },
  });
  return { nombre: a.name, moneda: a.currency, estado: a.account_status, zona: a.timezone_name };
}

/** Campañas (sin borradas ni archivadas) con sus métricas del período. Fechas "AAAA-MM-DD". */
export async function getCampaigns(since: string, until: string, currency: string): Promise<Campaign[]> {
  const factor = budgetFactor(currency);
  type Hijo = { data?: { id: string; status: string; effective_status: string; adset_id?: string }[] };
  const [campaigns, insights] = await Promise.all([
    allPages<{
      id: string;
      name: string;
      status: string;
      effective_status: string;
      objective: string;
      daily_budget?: string;
      lifetime_budget?: string;
      adsets?: Hijo;
      ads?: Hijo;
    }>(
      `${adAccountId()}/campaigns`,
      {
        // Conjuntos y anuncios en la misma llamada (expansión de campos): Meta limita las llamadas por cuenta.
        fields: "id,name,status,effective_status,objective,daily_budget,lifetime_budget,adsets.limit(200){status,effective_status},ads.limit(500){adset_id,status,effective_status}",
        effective_status: JSON.stringify(["ACTIVE", "PAUSED", "IN_PROCESS", "WITH_ISSUES", "PENDING_REVIEW", "DISAPPROVED", "PREAPPROVED"]),
        limit: 200,
      },
    ),
    allPages<InsightRow>(`${adAccountId()}/insights`, {
      level: "campaign",
      time_range: range(since, until),
      fields: `campaign_id,campaign_name,${insightFields}`,
      limit: 500,
    }),
  ]);
  const byId = new Map(insights.map((r) => [r.campaign_id, totalsOf(r)]));
  const estructuraDe = (c: (typeof campaigns)[number]): Estructura => ({
    conjuntos: (c.adsets?.data ?? []).map((h) => ({ id: h.id, status: h.status, efectivo: h.effective_status })),
    anuncios: (c.ads?.data ?? []).map((h) => ({ id: h.id, conjunto: h.adset_id ?? "", status: h.status, efectivo: h.effective_status })),
  });
  return campaigns
    .map((c) => ({
      id: c.id,
      nombre: c.name,
      estado: c.status,
      estadoReal: c.effective_status,
      objetivo: c.objective,
      presupuestoDiario: c.daily_budget ? num(c.daily_budget) / factor : null,
      presupuestoTotal: c.lifetime_budget ? num(c.lifetime_budget) / factor : null,
      metricas: metricsOf(byId.get(c.id) ?? EMPTY),
      estructura: estructuraDe(c),
    }))
    .sort((a, b) => (a.estado === b.estado ? b.metricas.gasto - a.metricas.gasto : a.estado === "ACTIVE" ? -1 : 1));
}

/**
 * Conjuntos y anuncios de una campaña con sus métricas del período: 2 llamadas (estructura con expansión de
 * campos e insights por anuncio, que se suman por conjunto). Devuelve también la cuenta de los conjuntos
 * para comprobar que la campaña es de la cuenta configurada.
 */
export async function getCampaignTree(campaignId: string, since: string, until: string, currency: string) {
  const factor = budgetFactor(currency);
  type AdMeta = { id: string; name: string; status: string; effective_status: string; creative?: { thumbnail_url?: string } };
  const [adsets, insights] = await Promise.all([
    allPages<{
      id: string;
      name: string;
      account_id: string;
      status: string;
      effective_status: string;
      daily_budget?: string;
      lifetime_budget?: string;
      ads?: { data: AdMeta[] };
    }>(`${campaignId}/adsets`, {
      fields: "id,name,account_id,status,effective_status,daily_budget,lifetime_budget,ads.limit(100){id,name,status,effective_status,creative{thumbnail_url}}",
      effective_status: JSON.stringify(["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED", "IN_PROCESS", "WITH_ISSUES", "PENDING_REVIEW", "DISAPPROVED", "PREAPPROVED"]),
      limit: 100,
    }),
    allPages<InsightRow & { adset_id?: string }>(`${campaignId}/insights`, {
      level: "ad",
      time_range: range(since, until),
      fields: `ad_id,adset_id,${insightFields}`,
      limit: 500,
    }),
  ]);
  const porAnuncio = new Map(insights.map((r) => [r.ad_id ?? "", totalsOf(r)]));
  const vivos = new Set(["ACTIVE", "PAUSED"]);
  const conjuntos: ConjuntoDetalle[] = adsets.map((s) => {
    const anuncios = (s.ads?.data ?? [])
      .filter((a) => vivos.has(a.status))
      .map((a) => ({
        id: a.id,
        nombre: a.name,
        status: a.status,
        efectivo: a.effective_status,
        miniatura: a.creative?.thumbnail_url ?? null,
        metricas: metricsOf(porAnuncio.get(a.id) ?? EMPTY),
      }))
      .sort((x, y) => y.metricas.gasto - x.metricas.gasto);
    const total = (s.ads?.data ?? []).reduce((t, a) => addTotals(t, porAnuncio.get(a.id) ?? EMPTY), EMPTY);
    return {
      id: s.id,
      nombre: s.name,
      status: s.status,
      efectivo: s.effective_status,
      presupuestoDiario: s.daily_budget ? num(s.daily_budget) / factor : null,
      presupuestoTotal: s.lifetime_budget ? num(s.lifetime_budget) / factor : null,
      metricas: metricsOf(total),
      anuncios,
    };
  });
  conjuntos.sort((x, y) => y.metricas.gasto - x.metricas.gasto);
  return { cuentas: [...new Set(adsets.map((s) => s.account_id))], conjuntos };
}

/** Lee un conjunto o un anuncio (para validar la cuenta y el estado antes de cambiarlo). */
export async function getAdObject(nivel: "conjunto" | "anuncio", id: string) {
  return graph<{ id: string; name: string; status: string; account_id: string; daily_budget?: string; campaign?: { id: string; name: string } }>(id, {
    params: { fields: nivel === "conjunto" ? "id,name,status,account_id,daily_budget,campaign{id,name}" : "id,name,status,account_id,campaign{id,name}" },
  });
}

/** Activa o pausa un conjunto o un anuncio. */
export async function setObjectStatus(id: string, status: "ACTIVE" | "PAUSED") {
  await graph(id, { method: "POST", params: { status } });
}

/** Totales de toda la cuenta en el período (el alcance y la frecuencia solo son exactos a este nivel). */
export async function getAccountTotals(since: string, until: string): Promise<Metrics> {
  const rows = await allPages<InsightRow>(`${adAccountId()}/insights`, { time_range: range(since, until), fields: insightFields });
  return metricsOf(rows[0] ? totalsOf(rows[0]) : EMPTY);
}

/** Gasto y compras por día de toda la cuenta. */
export async function getDaily(since: string, until: string): Promise<DayRow[]> {
  const rows = await allPages<InsightRow>(`${adAccountId()}/insights`, {
    time_range: range(since, until),
    time_increment: 1,
    fields: `date_start,${insightFields}`,
    limit: 100,
  });
  return rows.map((r) => {
    const t = totalsOf(r);
    return { dia: r.date_start ?? "", gasto: t.gasto, compras: t.compras, valorCompras: t.valorCompras };
  });
}

/** Lee una campaña (para validar un cambio contra su estado actual). */
export async function getCampaign(id: string) {
  return graph<{ id: string; name: string; status: string; daily_budget?: string; lifetime_budget?: string; account_id: string }>(id, {
    params: { fields: "id,name,status,daily_budget,lifetime_budget,account_id" },
  });
}

export async function setCampaignStatus(id: string, status: "ACTIVE" | "PAUSED") {
  await graph(id, { method: "POST", params: { status } });
}

/**
 * Enciende los conjuntos y luego los anuncios en pausa de una campaña (no toca la campaña).
 * Primero los conjuntos para que ningún anuncio quede encendido bajo un conjunto apagado a medias.
 */
export async function activatePausedChildren(campaignId: string): Promise<{ conjuntos: number; anuncios: number }> {
  const [conjuntos, anuncios] = await Promise.all([
    allPages<{ id: string; status: string }>(`${campaignId}/adsets`, { fields: "id,status", limit: 200 }),
    allPages<{ id: string; status: string }>(`${campaignId}/ads`, { fields: "id,status", limit: 500 }),
  ]);
  const pausados = (l: { id: string; status: string }[]) => l.filter((x) => x.status === "PAUSED");
  for (const x of pausados(conjuntos)) await graph(x.id, { method: "POST", params: { status: "ACTIVE" } });
  for (const x of pausados(anuncios)) await graph(x.id, { method: "POST", params: { status: "ACTIVE" } });
  return { conjuntos: pausados(conjuntos).length, anuncios: pausados(anuncios).length };
}

/** Presupuesto diario de una campaña o de un conjunto (mismo campo en Meta). */
export async function setCampaignDailyBudget(id: string, amount: number, currency: string) {
  await graph(id, { method: "POST", params: { daily_budget: Math.round(amount * budgetFactor(currency)) } });
}
