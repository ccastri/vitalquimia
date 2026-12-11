// Lee en el servidor la atribución de la visita (cookie vq_attr + cookies del Píxel) al crear un pedido.
import "server-only";
import { cookies, headers } from "next/headers";
import type { Attribution } from "./orders-shared";

const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id", "fbclid", "landing", "visita"] as const;
const clean = (v: unknown, max = 150) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max) : "");

export async function readAttribution(): Promise<Attribution | undefined> {
  const jar = await cookies();
  const h = await headers();
  const out: Attribution = {};

  try {
    const raw = jar.get("vq_attr")?.value;
    const text = raw && !raw.startsWith("{") ? decodeURIComponent(raw) : raw;
    const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    for (const k of KEYS) {
      const v = clean(data[k]);
      if (v) out[k] = v;
    }
  } catch {
    // cookie dañada: se ignora
  }

  const fbp = clean(jar.get("_fbp")?.value, 120);
  const fbc = clean(jar.get("_fbc")?.value, 300);
  if (/^fb\.\d\.\d+\.\d+$/.test(fbp)) out.fbp = fbp;
  if (/^fb\.\d\.\d+\..+$/.test(fbc)) out.fbc = fbc;
  else if (out.fbclid && out.visita) out.fbc = `fb.1.${new Date(out.visita).getTime() || Date.now()}.${out.fbclid}`;

  const ip = clean(h.get("x-forwarded-for")?.split(",")[0], 60);
  const ua = clean(h.get("user-agent"), 400);
  if (ip) out.ip = ip;
  if (ua) out.ua = ua;

  return Object.keys(out).length ? out : undefined;
}

/** "Facebook / Instagram pagado", "Instagram orgánico", "Directo"… para mostrar en el pedido. */
export function sourceLabel(a: Attribution | undefined): string {
  if (!a?.utm_source && !a?.fbclid) return "Directo o sin datos";
  const src = (a.utm_source ?? "").toLowerCase();
  const paid = /paid|cpc|ads?$|pauta/i.test(a.utm_medium ?? "") || Boolean(a.utm_id || a.fbclid);
  const name = /^(fb|facebook)/.test(src) ? "Facebook" : /^(ig|instagram)/.test(src) ? "Instagram" : src || "Meta";
  return `${name}${paid ? " · pauta" : ""}${a.utm_campaign ? ` · ${a.utm_campaign}` : ""}`;
}
