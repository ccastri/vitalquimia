"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin-session";
import { logAdsChange } from "@/lib/ads-log";
import { maxDailyBudget, MIN_DAILY_BUDGET } from "@/lib/campaign-draft";
import { adAccountId, adsEnabled, isRateLimit, MetaApiError } from "@/lib/meta";
import { metaCatalogEnabled, syncMetaCatalog, type SyncResult } from "@/lib/meta-catalog";
import { periodRange } from "@/lib/ads-period";
import {
  accountCurrency,
  activatePausedChildren,
  budgetFactor,
  getAdObject,
  getCampaign,
  getCampaignTree,
  setCampaignDailyBudget,
  setCampaignStatus,
  setObjectStatus,
  type ConjuntoDetalle,
} from "@/lib/meta-ads";
import { formatPrice } from "@/lib/site";

type Result = { ok: true } | { ok: false; error: string };

/** Tope de presupuesto diario por campaña que se puede poner desde la tienda (META_MAX_DAILY_BUDGET, COP). */
const maxDaily = () => maxDailyBudget();
const MIN_DAILY = MIN_DAILY_BUDGET;

const isId = (id: unknown) => /^\d{6,25}$/.test(String(id));
const fail = (error: unknown): Result => ({
  ok: false,
  error: isRateLimit(error)
    ? "Meta pidió una pausa por demasiadas consultas a la cuenta. Espera unos minutos y vuelve a intentar."
    : error instanceof MetaApiError ? `Meta respondió: ${error.message}` : error instanceof Error ? error.message : String(error),
});

/** La campaña tiene que ser de la cuenta configurada (no se puede tocar otra con el mismo token). */
async function ownCampaign(id: string) {
  const c = await getCampaign(id);
  if (`act_${c.account_id}` !== adAccountId()) throw new Error("La campaña no es de esta cuenta publicitaria.");
  return c;
}

/**
 * Activa o pausa una campaña. Con `encenderHijos` (solo al activar) también enciende sus conjuntos y
 * anuncios en pausa, porque Meta solo entrega si los tres niveles están encendidos. Funciona aunque la
 * campaña ya esté activa (para la campaña que «no sale» porque sus anuncios están apagados).
 */
export async function changeCampaignStatus(id: string, status: "ACTIVE" | "PAUSED", encenderHijos = false): Promise<Result> {
  const operator = await requireAdmin();
  if (!adsEnabled()) return { ok: false, error: "Meta Ads no está configurado." };
  if (!isId(id) || (status !== "ACTIVE" && status !== "PAUSED")) return { ok: false, error: "Datos no válidos." };
  const hijos = encenderHijos === true && status === "ACTIVE";
  try {
    const c = await ownCampaign(id);
    if (c.status === status && !hijos) return { ok: true };
    // Primero lo de adentro y la campaña de último: así empieza a gastar solo cuando todo quedó listo.
    if (hijos) {
      const n = await activatePausedChildren(id);
      if (n.conjuntos || n.anuncios) {
        await logAdsChange(operator, c.name, `Encendió ${n.conjuntos} conjunto(s) y ${n.anuncios} anuncio(s) en pausa`);
      }
    }
    if (c.status !== status) {
      await setCampaignStatus(id, status);
      await logAdsChange(operator, c.name, status === "ACTIVE" ? "Activó la campaña" : "Pausó la campaña");
    }
    revalidatePath("/admin/campanas");
    return { ok: true };
  } catch (error) {
    revalidatePath("/admin/campanas"); // si falló a la mitad, que la tabla muestre lo que sí cambió
    return fail(error);
  }
}

/** Valida un presupuesto diario nuevo (mínimo y tope META_MAX_DAILY_BUDGET). */
function budgetProblem(value: number): string | null {
  if (!Number.isFinite(value)) return "Datos no válidos.";
  if (value < MIN_DAILY) return `El mínimo es ${formatPrice(MIN_DAILY)} diarios.`;
  if (value > maxDaily()) return `El tope desde la tienda es ${formatPrice(maxDaily())} diarios. Para más, cámbialo en el Administrador de anuncios.`;
  return null;
}

/**
 * Cambia el presupuesto diario si sigue siendo el que vio la persona: si alguien lo cambió mientras tanto
 * (otra persona, o en el Administrador de anuncios), no se pisa. Devuelve el valor anterior.
 */
async function applyBudget(id: string, metaDaily: string, value: number, seen: number): Promise<number> {
  const moneda = await accountCurrency();
  const current = Number(metaDaily) / budgetFactor(moneda);
  if (Math.round(current) !== Math.round(seen)) {
    throw new Error(`El presupuesto cambió mientras tanto (ahora ${formatPrice(current)}). Recarga la página.`);
  }
  await setCampaignDailyBudget(id, value, moneda);
  return current;
}

export async function changeCampaignBudget(id: string, amount: number, seen: number): Promise<Result> {
  const operator = await requireAdmin();
  if (!adsEnabled()) return { ok: false, error: "Meta Ads no está configurado." };
  const value = Math.round(Number(amount));
  if (!isId(id)) return { ok: false, error: "Datos no válidos." };
  const problem = budgetProblem(value);
  if (problem) return { ok: false, error: problem };
  try {
    const c = await ownCampaign(id);
    if (!c.daily_budget) return { ok: false, error: "Esta campaña tiene el presupuesto en sus conjuntos: ábrela y cámbialo en el conjunto." };
    const before = await applyBudget(id, c.daily_budget, value, seen);
    await logAdsChange(operator, c.name, `Presupuesto diario: ${formatPrice(before)} → ${formatPrice(value)}`);
    revalidatePath("/admin/campanas");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

// ── Conjuntos y anuncios (spec 004) ──────────────────────────────────────────────────────────────
// Estas acciones no recargan la página entera (serían 5 llamadas a Meta): la tarjeta actualiza su fila.

type Nivel = "conjunto" | "anuncio";

/** El conjunto o anuncio tiene que ser de la cuenta configurada (CA-7). */
async function ownObject(nivel: Nivel, id: string) {
  const o = await getAdObject(nivel, id);
  if (`act_${o.account_id}` !== adAccountId()) throw new Error(`El ${nivel} no es de esta cuenta publicitaria.`);
  return o;
}

/** Conjuntos y anuncios de una campaña con sus métricas del período, al abrirla (CA-1, CA-2: 2 llamadas). */
export async function loadCampaignTree(
  campaignId: string,
  dias: number,
): Promise<{ ok: true; conjuntos: ConjuntoDetalle[] } | { ok: false; error: string; limite: boolean }> {
  await requireAdmin();
  if (!adsEnabled()) return { ok: false, error: "Meta Ads no está configurado.", limite: false };
  if (!isId(campaignId)) return { ok: false, error: "Datos no válidos.", limite: false };
  try {
    const { since, until } = periodRange(dias);
    const tree = await getCampaignTree(campaignId, since, until, await accountCurrency());
    if (tree.cuentas.some((c) => `act_${c}` !== adAccountId())) {
      return { ok: false, error: "La campaña no es de esta cuenta publicitaria.", limite: false };
    }
    return { ok: true, conjuntos: tree.conjuntos };
  } catch (error) {
    return { ...(fail(error) as { ok: false; error: string }), limite: isRateLimit(error) };
  }
}

/** Activa o pausa un conjunto o un anuncio (CA-3). Si ya está así, no escribe. */
export async function changeChildStatus(nivel: Nivel, id: string, status: "ACTIVE" | "PAUSED"): Promise<Result> {
  const operator = await requireAdmin();
  if (!adsEnabled()) return { ok: false, error: "Meta Ads no está configurado." };
  if ((nivel !== "conjunto" && nivel !== "anuncio") || !isId(id) || (status !== "ACTIVE" && status !== "PAUSED")) {
    return { ok: false, error: "Datos no válidos." };
  }
  try {
    const o = await ownObject(nivel, id);
    if (o.status === status) return { ok: true };
    await setObjectStatus(id, status);
    const verbo = status === "ACTIVE" ? "Activó" : "Pausó";
    await logAdsChange(operator, o.campaign?.name ?? "Campaña", `${verbo} el ${nivel} «${o.name}»`);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

/** Presupuesto diario de un conjunto (CA-6): mismas reglas que el de la campaña. */
export async function changeAdsetBudget(id: string, amount: number, seen: number): Promise<Result> {
  const operator = await requireAdmin();
  if (!adsEnabled()) return { ok: false, error: "Meta Ads no está configurado." };
  const value = Math.round(Number(amount));
  if (!isId(id)) return { ok: false, error: "Datos no válidos." };
  const problem = budgetProblem(value);
  if (problem) return { ok: false, error: problem };
  try {
    const o = await ownObject("conjunto", id);
    if (!o.daily_budget) return { ok: false, error: "Este conjunto no tiene presupuesto diario propio; cámbialo en la campaña o en Meta." };
    const before = await applyBudget(id, o.daily_budget, value, seen);
    await logAdsChange(operator, o.campaign?.name ?? "Campaña", `Presupuesto diario del conjunto «${o.name}»: ${formatPrice(before)} → ${formatPrice(value)}`);
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

/** «Sincronizar ahora»: envía el catálogo completo de la tienda a Meta. */
export async function syncCatalogNow(): Promise<{ ok: true; result: SyncResult } | { ok: false; error: string }> {
  const operator = await requireAdmin();
  if (!metaCatalogEnabled()) return { ok: false, error: "Faltan META_CATALOG_ID o META_ADS_TOKEN." };
  try {
    const result = await syncMetaCatalog();
    await logAdsChange(operator, "Catálogo", `Sincronizó ${result.enviados} productos con Meta${result.borrados ? ` y quitó ${result.borrados}` : ""}`);
    revalidatePath("/admin/campanas");
    return { ok: true, result };
  } catch (error) {
    return fail(error) as { ok: false; error: string };
  }
}
