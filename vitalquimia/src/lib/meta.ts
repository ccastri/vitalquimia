// Conexión con Meta (Facebook / Instagram) desde el servidor. Los tokens nunca llegan al navegador.
//
// Variables (Vercel → Settings → Environment Variables, y .env.local para probar):
//   META_ADS_TOKEN        token del usuario del sistema (ads_management, ads_read, business_management, catalog_management)
//   META_AD_ACCOUNT_ID    cuenta publicitaria, "act_123…" (o solo el número)
//   META_CAPI_TOKEN       token de la API de Conversiones (si falta se usa META_ADS_TOKEN)
//   META_TEST_EVENT_CODE  opcional: código "TEST…" del Administrador de eventos para ver los eventos en "Probar eventos"
//   META_CATALOG_ID       catálogo de Commerce Manager al que la tienda envía los productos (src/lib/meta-catalog.ts)
//   META_PAGE_ID          página de Facebook con la que se publican los anuncios creados desde la tienda (spec 003)
//   META_INSTAGRAM_ID     opcional: cuenta de Instagram conectada a la página, para anunciar también allí
//   META_ADS_SANDBOX      "1" permite publicar campañas fuera de producción (por defecto solo se simula)
//   META_API_VERSION      opcional: versión de la Graph API (por defecto la de abajo)
import "server-only";
import { createHash } from "node:crypto";
import { site } from "./site";

const API_VERSION = () => process.env.META_API_VERSION || "v24.0";

export const pixelId = () => process.env.NEXT_PUBLIC_META_PIXEL_ID || site.metaPixelId;
export const adsToken = () => process.env.META_ADS_TOKEN ?? "";
export const capiToken = () => process.env.META_CAPI_TOKEN || process.env.META_ADS_TOKEN || "";
export const catalogId = () => process.env.META_CATALOG_ID ?? "";
export const adAccountId = () => {
  const raw = (process.env.META_AD_ACCOUNT_ID ?? "").trim();
  if (!raw) return "";
  return raw.startsWith("act_") ? raw : `act_${raw}`;
};

export const pageId = () => (process.env.META_PAGE_ID ?? "").trim();
export const instagramId = () => (process.env.META_INSTAGRAM_ID ?? "").trim() || undefined;

/** Crear o activar campañas en Meta: solo en producción, o en otro entorno con META_ADS_SANDBOX=1 (spec 003, CA-13). */
export const adsWriteAllowed = () => process.env.VERCEL_ENV === "production" || process.env.META_ADS_SANDBOX === "1";

/** El panel de campañas necesita token y cuenta publicitaria. */
export const adsEnabled = () => Boolean(adsToken() && adAccountId());

/** La API de Conversiones necesita token y píxel. */
export const capiEnabled = () => Boolean(capiToken() && pixelId());

/** URL pública de la tienda (feeds, event_source_url). */
export function siteUrl() {
  const explicit = process.env.SITE_URL?.replace(/\/+$/, "");
  if (explicit) return explicit;
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (prod) return `https://${prod}`;
  return "http://localhost:3000";
}

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly code?: number,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Meta pidió esperar: límite de llamadas de la app, del usuario o de la cuenta publicitaria. */
export const isRateLimit = (e: unknown) =>
  e instanceof MetaApiError &&
  (e.code === 4 || e.code === 17 || e.code === 32 || e.code === 613 || (e.code !== undefined && e.code >= 80000 && e.code <= 80014));

/** Llamada a la Graph API. Lanza MetaApiError con el mensaje de Meta (sin el token). */
export async function graph<T>(
  path: string,
  opts: { method?: "GET" | "POST"; params?: Record<string, string | number | undefined>; token?: string; body?: unknown } = {},
): Promise<T> {
  const token = opts.token ?? adsToken();
  if (!token) throw new MetaApiError("Falta el token de Meta.");
  const url = new URL(`https://graph.facebook.com/${API_VERSION()}/${path.replace(/^\/+/, "")}`);
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; error_user_msg?: string; code?: number } };
  if (!res.ok || json.error) {
    const e = json.error;
    throw new MetaApiError(e?.error_user_msg || e?.message || `HTTP ${res.status}`, e?.code, res.status);
  }
  return json as T;
}

/** SHA-256 en hexadecimal, como lo pide Meta para los datos del cliente. */
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Normaliza y cifra un dato del cliente; vacío → undefined (no se envía). */
export function hashed(value: string | undefined, kind: "text" | "phone" = "text") {
  if (!value) return undefined;
  let v = value.trim().toLowerCase();
  if (kind === "phone") {
    v = v.replace(/\D/g, "");
    if (/^3\d{9}$/.test(v)) v = `57${v}`; // celular colombiano sin indicativo
  } else {
    v = v.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
  }
  return v ? sha256(v) : undefined;
}
