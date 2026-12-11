"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export const ATTRIBUTION_COOKIE = "vq_attr";
const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id", "fbclid"] as const;
const DAYS = 30;

/**
 * También cuenta las visitas a páginas dentro de la tienda para el Píxel (ver abajo).
 *
 * Guarda de dónde llegó la visita (UTM del anuncio o fbclid) en una cookie de 30 días; el checkout la
 * adjunta al pedido. Solo se reemplaza cuando llega otra visita con UTM o clic de anuncio (último
 * clic pagado), no con una visita directa. Si el clic trae fbclid y el Píxel está bloqueado, deja
 * igual la cookie _fbc con el formato de Meta para la API de Conversiones.
 */
export function AttributionCapture() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const found = Object.fromEntries(KEYS.map((k) => [k, params.get(k)?.slice(0, 150)]).filter(([, v]) => v));
    if (!Object.keys(found).length) return;
    const now = Date.now();
    const value = { ...found, landing: window.location.pathname.slice(0, 150), visita: new Date(now).toISOString() };
    const maxAge = DAYS * 86400;
    document.cookie = `${ATTRIBUTION_COOKIE}=${encodeURIComponent(JSON.stringify(value))}; Max-Age=${maxAge}; Path=/; SameSite=Lax; Secure`;
    if (found.fbclid && !/(?:^|; )_fbc=/.test(document.cookie)) {
      document.cookie = `_fbc=fb.1.${now}.${encodeURIComponent(found.fbclid)}; Max-Age=${90 * 86400}; Path=/; SameSite=Lax; Secure`;
    }
  }, []);

  // El Píxel cuenta el PageView de la primera carga; los cambios de página dentro de la tienda
  // (navegación sin recargar) se cuentan aquí para que las audiencias por visita estén completas.
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.fbq?.("track", "PageView");
  }, [pathname]);

  return null;
}
