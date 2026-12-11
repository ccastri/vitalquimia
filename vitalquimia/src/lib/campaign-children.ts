// Los tres niveles de la pauta en Meta: campaña → conjuntos → anuncios. Meta solo entrega un anuncio si
// están encendidos la campaña, su conjunto y el anuncio. Aquí, sin Meta ni React: conteos, «salud» de la
// campaña (sale o no, y por qué), estado efectivo tras un cambio local y avisos antes de pausar.

export type Status = "ACTIVE" | "PAUSED" | string;

/** Conjunto o anuncio con su estado configurado (interruptor) y el efectivo que reporta Meta. */
export type Nodo = { id: string; status: Status; efectivo: string };
export type NodoAnuncio = Nodo & { conjunto: string };
export type Estructura = { conjuntos: Nodo[]; anuncios: NodoAnuncio[] };

export type Encendidos = { total: number; encendidos: number };
export type Hijos = { conjuntos: Encendidos; anuncios: Encendidos };

const VIVOS = new Set(["ACTIVE", "PAUSED"]); // sin archivados ni borrados
const PAUSAS = new Set(["PAUSED", "ADSET_PAUSED", "CAMPAIGN_PAUSED"]);
const REVISION = new Set(["PENDING_REVIEW", "IN_PROCESS", "PREAPPROVED", "PENDING_BILLING_INFO"]);

export const estructuraVacia = (): Estructura => ({ conjuntos: [], anuncios: [] });

/** Quita archivados y borrados. */
export const vivos = (e: Estructura): Estructura => ({
  conjuntos: e.conjuntos.filter((n) => VIVOS.has(n.status)),
  anuncios: e.anuncios.filter((n) => VIVOS.has(n.status)),
});

export function contar(e: Estructura): Hijos {
  const v = vivos(e);
  const on = (l: Nodo[]) => l.filter((n) => n.status === "ACTIVE").length;
  return {
    conjuntos: { total: v.conjuntos.length, encendidos: on(v.conjuntos) },
    anuncios: { total: v.anuncios.length, encendidos: on(v.anuncios) },
  };
}

/** Cuántos conjuntos y anuncios hay en pausa (para ofrecer encenderlos con la campaña). */
export const enPausa = (h: Hijos) => ({
  conjuntos: h.conjuntos.total - h.conjuntos.encendidos,
  anuncios: h.anuncios.total - h.anuncios.encendidos,
});

/** «2 conjuntos y 1 anuncio» (vacío si no hay nada en pausa). */
export function textoPausa(h: Hijos) {
  const p = enPausa(h);
  const parte = (n: number, uno: string, varios: string) => (n ? `${n} ${n === 1 ? uno : varios}` : "");
  return [parte(p.conjuntos, "conjunto", "conjuntos"), parte(p.anuncios, "anuncio", "anuncios")].filter(Boolean).join(" y ");
}

/**
 * Estado efectivo que se muestra después de un cambio hecho desde la tienda, sin volver a pedir a Meta:
 * si el propio interruptor o uno de arriba está apagado, eso manda; si se acaba de encender y Meta decía
 * «en pausa», se muestra encendido (Meta puede pasarlo a revisión unos minutos después).
 */
export function efectivoLocal(propio: Status, efectivoMeta: string, campana: Status, conjunto?: Status): string {
  if (propio !== "ACTIVE") return "PAUSED";
  if (campana !== "ACTIVE") return "CAMPAIGN_PAUSED";
  if (conjunto !== undefined && conjunto !== "ACTIVE") return "ADSET_PAUSED";
  return PAUSAS.has(efectivoMeta) ? "ACTIVE" : efectivoMeta;
}

export type Salud = { sale: boolean; motivo: string; nivel: "campaña" | "conjuntos" | "anuncios" | null };

/** ¿La campaña está saliendo? Si no, el motivo y el nivel que lo impide (CA-5). */
export function salud(campana: Status, campanaEfectivo: string, estructura: Estructura): Salud {
  const e = vivos(estructura);
  if (campana !== "ACTIVE") return { sale: false, motivo: "Campaña en pausa", nivel: "campaña" };
  if (!e.anuncios.length) return { sale: false, motivo: "No tiene anuncios", nivel: "anuncios" };
  const conjuntosOn = new Set(e.conjuntos.filter((n) => n.status === "ACTIVE").map((n) => n.id));
  if (!conjuntosOn.size) return { sale: false, motivo: "Sus conjuntos están en pausa", nivel: "conjuntos" };
  const candidatos = e.anuncios.filter((a) => a.status === "ACTIVE" && conjuntosOn.has(a.conjunto));
  if (!candidatos.length) return { sale: false, motivo: "Sus anuncios están en pausa", nivel: "anuncios" };
  const ef = candidatos.map((a) => efectivoLocal(a.status, a.efectivo, campana, "ACTIVE"));
  if (["DISAPPROVED", "WITH_ISSUES"].includes(campanaEfectivo)) {
    return { sale: false, motivo: campanaEfectivo === "DISAPPROVED" ? "Campaña rechazada" : "Campaña con problemas", nivel: "campaña" };
  }
  if (ef.includes("ACTIVE")) return { sale: true, motivo: "Saliendo", nivel: null };
  if (ef.some((s) => REVISION.has(s))) return { sale: false, motivo: "Anuncios en revisión de Meta", nivel: "anuncios" };
  if (ef.includes("DISAPPROVED")) return { sale: false, motivo: "Anuncio rechazado por Meta", nivel: "anuncios" };
  if (ef.includes("WITH_ISSUES")) return { sale: false, motivo: "Anuncio con problemas", nivel: "anuncios" };
  return { sale: false, motivo: "Meta no lo está entregando", nivel: "anuncios" };
}

/**
 * ¿Pausar este conjunto o anuncio deja sin nada que mostrar a una campaña activa que hoy sí tiene algo
 * encendido? Para avisar en la confirmación (CA-4).
 */
export function dejaSinNada(campana: Status, estructura: Estructura, nivel: "conjunto" | "anuncio", id: string): boolean {
  if (campana !== "ACTIVE") return false;
  const antes = vivos(estructura);
  const despues: Estructura =
    nivel === "conjunto"
      ? { ...antes, conjuntos: antes.conjuntos.map((n) => (n.id === id ? { ...n, status: "PAUSED" } : n)) }
      : { ...antes, anuncios: antes.anuncios.map((n) => (n.id === id ? { ...n, status: "PAUSED" } : n)) };
  const algoEncendido = (e: Estructura) => {
    const on = new Set(e.conjuntos.filter((n) => n.status === "ACTIVE").map((n) => n.id));
    return e.anuncios.some((a) => a.status === "ACTIVE" && on.has(a.conjunto));
  };
  return algoEncendido(antes) && !algoEncendido(despues);
}

/** Aplica los cambios hechos desde la tienda sobre lo que trajo Meta (solo si Meta aún muestra el valor de antes). */
export function conCambios(e: Estructura, cambios: Record<string, { antes: Status; ahora: Status }>): Estructura {
  const aplicar = <T extends Nodo>(n: T): T => {
    const c = cambios[n.id];
    return c && n.status === c.antes ? { ...n, status: c.ahora } : n;
  };
  return { conjuntos: e.conjuntos.map(aplicar), anuncios: e.anuncios.map(aplicar) };
}
