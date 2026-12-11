"use server";

// Acciones del constructor de campañas (spec 003). Todas empiezan con requireAdmin (CA-1). El navegador solo manda el id,
// la versión y los campos del borrador; precios, fotos, cuenta, página y píxel los decide el servidor (CA-3, CA-11).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-session";
import { logAdsChange } from "@/lib/ads-log";
import { blocks, emptyDraft, maxDailyBudget, normalizeDraft, type ReviewItem } from "@/lib/campaign-draft";
import { createDraft, discardDraft, draftsEnabled, getDraft, isDraftId, lockForPublish, markActivated, saveDraft } from "@/lib/campaign-drafts";
import { adsEnabled, adsWriteAllowed, MetaApiError } from "@/lib/meta";
import { activateInMeta, archiveInMeta, previewPayloads, reviewWithServerData, runPublish } from "@/lib/meta-publish";

type Fail = { ok: false; error: string; revision?: ReviewItem[] };
const fail = (error: unknown): Fail => ({
  ok: false,
  error: error instanceof MetaApiError ? `Meta respondió: ${error.message}` : error instanceof Error ? error.message : String(error),
});
const CONFLICT = "El borrador cambió mientras tanto (otra persona lo editó o lo publicó). Recarga la página.";
const path = (id: string) => `/admin/campanas/borradores/${id}`;

function ensureStore() {
  if (!draftsEnabled()) throw new Error("Falta PEDIDOS_TABLE: los borradores se guardan en DynamoDB.");
}

/** «Nueva campaña»: crea el borrador vacío y abre el editor. */
export async function createDraftAction() {
  const operator = await requireAdmin();
  ensureStore();
  const id = await createDraft(operator, emptyDraft());
  redirect(path(id));
}

export async function duplicateDraftAction(id: string) {
  const operator = await requireAdmin();
  ensureStore();
  if (!isDraftId(id)) throw new Error("Borrador no válido.");
  const d = await getDraft(id);
  if (!d) throw new Error("El borrador no existe.");
  const copy = await createDraft(operator, { ...d.datos, nombre: `${d.datos.nombre} (copia)`.slice(0, 120) });
  redirect(path(copy));
}

export async function saveDraftAction(id: string, version: number, raw: unknown): Promise<{ ok: true; version: number; revision: ReviewItem[] } | Fail> {
  const operator = await requireAdmin();
  if (!isDraftId(id) || !Number.isInteger(version)) return { ok: false, error: "Datos no válidos." };
  const n = normalizeDraft(raw, maxDailyBudget());
  if (!n.ok) return { ok: false, error: n.error };
  try {
    ensureStore();
    const r = await saveDraft(id, version, n.datos, operator);
    if (r.status === "conflict") return { ok: false, error: CONFLICT };
    const { items } = await reviewWithServerData(n.datos);
    revalidatePath(path(id));
    return { ok: true, version: r.version, revision: items };
  } catch (error) {
    return fail(error);
  }
}

export type PublishResult =
  | { ok: true; simulado: true; cuerpos: unknown; revision: ReviewItem[] }
  | { ok: true; simulado: false; campaignId?: string }
  | Fail;

/**
 * «Publicar en pausa» (o «Reintentar»): revisa con datos del servidor, toma el bloqueo y crea en Meta lo que falta,
 * todo en PAUSED. Fuera de producción, sin META_ADS_SANDBOX=1, solo devuelve los cuerpos que enviaría (CA-13).
 */
export async function publishDraftAction(id: string, version: number): Promise<PublishResult> {
  const operator = await requireAdmin();
  if (!isDraftId(id) || !Number.isInteger(version)) return { ok: false, error: "Datos no válidos." };
  try {
    ensureStore();
    if (!adsEnabled()) return { ok: false, error: "Meta Ads no está configurado (META_ADS_TOKEN y META_AD_ACCOUNT_ID)." };
    const draft = await getDraft(id);
    if (!draft) return { ok: false, error: "El borrador no existe." };
    if (draft.version !== version) return { ok: false, error: CONFLICT };
    if (draft.estado !== "borrador" && draft.estado !== "incompleta" && draft.estado !== "publicando") {
      return { ok: false, error: "Este borrador ya se publicó." };
    }

    const { items, catalog } = await reviewWithServerData(draft.datos);
    if (blocks(items)) return { ok: false, error: "La revisión tiene puntos que bloquean la publicación.", revision: items };

    if (!adsWriteAllowed()) {
      return { ok: true, simulado: true, cuerpos: await previewPayloads(draft, catalog), revision: items };
    }

    const locked = await lockForPublish(id, version, operator);
    if (!locked) return { ok: false, error: "Ya se está publicando (o cambió mientras tanto). Espera un momento y recarga." };

    const retry = draft.estado !== "borrador";
    const r = await runPublish(locked, catalog);
    await logAdsChange(
      operator,
      draft.datos.nombre,
      r.ok ? `${retry ? "Completó la publicación" : "Publicó la campaña"} en pausa desde la tienda` : `Publicación incompleta: ${r.error.slice(0, 200)}`,
    );
    revalidatePath(path(id));
    revalidatePath("/admin/campanas");
    return r.ok ? { ok: true, simulado: false, campaignId: r.meta.campaignId } : { ok: false, error: r.error };
  } catch (error) {
    return fail(error);
  }
}

/** «Activar»: repite la revisión (el stock pudo cambiar) y activa anuncio, conjunto y campaña (CA-10). */
export async function activateDraftAction(id: string): Promise<{ ok: true } | Fail> {
  const operator = await requireAdmin();
  if (!isDraftId(id)) return { ok: false, error: "Datos no válidos." };
  try {
    ensureStore();
    if (!adsWriteAllowed()) return { ok: false, error: "Fuera de producción no se activan campañas (META_ADS_SANDBOX)." };
    const draft = await getDraft(id);
    if (!draft) return { ok: false, error: "El borrador no existe." };
    if (draft.estado !== "publicada") return { ok: false, error: "Primero hay que publicarla completa en pausa." };
    const { items } = await reviewWithServerData(draft.datos);
    if (blocks(items)) return { ok: false, error: "No se activó: la revisión encontró problemas nuevos.", revision: items };
    await activateInMeta(draft.meta);
    await markActivated(id, operator);
    await logAdsChange(operator, draft.datos.nombre, "Activó la campaña creada desde la tienda");
    revalidatePath(path(id));
    revalidatePath("/admin/campanas");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

/** «Descartar»: si la publicación quedó incompleta, archiva en Meta lo que se alcanzó a crear. */
export async function discardDraftAction(id: string, version: number): Promise<{ ok: true } | Fail> {
  const operator = await requireAdmin();
  if (!isDraftId(id) || !Number.isInteger(version)) return { ok: false, error: "Datos no válidos." };
  try {
    ensureStore();
    const draft = await getDraft(id);
    if (!draft) return { ok: false, error: "El borrador no existe." };
    if (draft.estado === "publicada") return { ok: false, error: "Ya está publicada: páusala o archívala en el Administrador de anuncios." };
    if (draft.meta.campaignId) {
      if (!adsWriteAllowed()) return { ok: false, error: "Tiene objetos en Meta y fuera de producción no se archivan." };
      await archiveInMeta(draft.meta);
    }
    const r = await discardDraft(id, version, operator);
    if (r.status === "conflict") return { ok: false, error: CONFLICT };
    await logAdsChange(operator, draft.datos.nombre || "Borrador sin nombre", draft.meta.campaignId ? "Descartó el borrador y archivó lo creado en Meta" : "Descartó el borrador");
    revalidatePath("/admin/campanas");
  } catch (error) {
    return fail(error);
  }
  redirect("/admin/campanas");
}
