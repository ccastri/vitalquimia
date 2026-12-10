"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { formatPrice } from "@/lib/site";
import { approveSuggestions, discardSuggestions } from "./price-actions";

export type SuggestionItem = {
  key: string;
  label: string;
  casa: string;
  costo: number;
  precio: number;
  sugerido: number;
  nombreLista: string;
  archivo: string;
  cargado: string;
  por: string;
};

const pct = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n * 100)}%`;
const fmtDate = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

/**
 * Precios sugeridos por revisar (vienen de «Cargar Excel → Lista de precios»). El administrador aprueba
 * o descarta cada uno. Nada cambia en la tienda hasta aprobar.
 */
export function PriceSuggestions({ items }: { items: SuggestionItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => !q || `${i.label} ${i.casa} ${i.nombreLista}`.toLowerCase().includes(q));
  }, [items, query]);
  const chosen = items.filter((i) => selected.has(i.key));
  const allVisible = visible.length > 0 && visible.every((i) => selected.has(i.key));
  const up = items.filter((i) => i.sugerido > i.precio).length;
  const belowCost = items.filter((i) => i.costo > 0 && i.sugerido < i.costo).length;
  const source = items[0];

  const decide = (keys: string[], what: "aprobar" | "descartar") => {
    if (!keys.length) return;
    if (what === "aprobar") {
      // Un precio bajo el costo casi siempre es un error de la lista (p. ej. «$168,90» en vez de «$168.900»).
      const below = items.filter((i) => keys.includes(i.key) && i.costo > 0 && i.sugerido < i.costo);
      if (
        below.length &&
        !confirm(
          `⚠ ${below.length} de estos precios quedan por debajo del costo (p. ej. ${below[0].label}: ${formatPrice(below[0].sugerido)}, costo ${formatPrice(below[0].costo)}).\n\nSuele ser un error en la lista. ¿Aprobar de todas formas?`,
        )
      )
        return;
      if (!below.length && keys.length > 1 && !confirm(`¿Aprobar ${keys.length} precios? Cambian en la tienda de inmediato.`)) return;
    }
    start(async () => {
      const res = await (what === "aprobar" ? approveSuggestions(keys) : discardSuggestions(keys)).catch(() => ({
        ok: false as const,
        error: "Revisa la conexión.",
      }));
      if (!res.ok) return setFlash({ ok: false, text: res.error });
      setSelected((s) => new Set([...s].filter((k) => !keys.includes(k))));
      setFlash({
        ok: true,
        text: what === "aprobar" ? `✓ ${res.hechas} precios aprobados: ya se ven en la tienda.` : `${res.hechas} sugerencias descartadas.`,
      });
      router.refresh();
    });
  };

  const toggle = (key: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });


  return (
    <section id="precios-sugeridos" className="mb-10 scroll-mt-6 rounded-2xl border border-ink/[0.06] bg-white px-5 py-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)] sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="t-section">Precios sugeridos</h2>
          <p className="t-note mt-1">
            Salen de «⬆ Cargar Excel → Lista de precios». Revisa cada precio y apruébalo o descártalo:{" "}
            <strong>la tienda no cambia hasta que apruebes.</strong>
          </p>
        </div>
      </div>

      {flash && (
        <p
          role={flash.ok ? "status" : "alert"}
          className={`mt-4 rounded-xl px-4 py-3 text-sm font-semibold ring-1 ${
            flash.ok ? "bg-olive/10 text-olive-deep ring-olive/20" : "bg-red-50 text-red-700 ring-red-200"
          }`}
        >
          {flash.ok ? "" : "⚠ "}
          {flash.text}
        </p>
      )}

      {items.length === 0 && (
        <p className="t-note mt-4">
          ✓ No hay precios por revisar. Los aprobados ya están en la tienda; el detalle queda en el «Historial de cambios» al pie de la página.
        </p>
      )}

      {items.length > 0 && (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <p className="text-ink">
              <strong>{items.length}</strong> por revisar · ▲ {up} suben · ▼ {items.length - up} bajan
              {belowCost > 0 && <span className="ml-2 font-semibold text-red-700">· ⚠ {belowCost} bajo el costo</span>}
            </p>
            {source && (
              <p className="t-note">
                De «{source.archivo}», cargado por {source.por} el {fmtDate.format(new Date(source.cargado))}
              </p>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar…"
              aria-label="Buscar en precios sugeridos"
              className="admin-input max-w-xs flex-1"
            />
            <button
              type="button"
              disabled={pending || !chosen.length}
              onClick={() => decide(chosen.map((i) => i.key), "aprobar")}
              className="cta-primary h-11 disabled:opacity-50"
            >
              ✓ Aprobar seleccionados ({chosen.length})
            </button>
            <button
              type="button"
              disabled={pending || !chosen.length}
              onClick={() => decide(chosen.map((i) => i.key), "descartar")}
              className="cta-secondary h-11 ring-1 ring-ink/10 disabled:opacity-50"
            >
              ✕ Descartar seleccionados
            </button>
          </div>

          <div className="mt-4 max-h-[32rem] overflow-auto rounded-xl border border-ink/[0.06]">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-shell text-xs uppercase tracking-wide text-stone">
                <tr>
                  <th className="w-10 px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label="Seleccionar todos los visibles"
                      checked={allVisible}
                      onChange={() =>
                        setSelected((s) => {
                          const n = new Set(s);
                          for (const i of visible) {
                            if (allVisible) n.delete(i.key);
                            else n.add(i.key);
                          }
                          return n;
                        })
                      }
                    />
                  </th>
                  <th className="px-3 py-2">Producto</th>
                  <th className="px-3 py-2 text-right">Costo</th>
                  <th className="px-3 py-2 text-right">Actual</th>
                  <th className="px-3 py-2 text-right">Sugerido</th>
                  <th className="px-3 py-2 text-right">Cambio</th>
                  <th className="px-3 py-2 text-right">Margen</th>
                  <th className="px-3 py-2 text-right">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06]">
                {visible.map((i) => {
                  const change = i.precio ? (i.sugerido - i.precio) / i.precio : 0;
                  const margin = i.costo ? (i.sugerido - i.costo) / i.sugerido : null;
                  const below = i.costo > 0 && i.sugerido < i.costo;
                  return (
                    <tr key={i.key} className={selected.has(i.key) ? "bg-cream/60" : undefined}>
                      <td className="px-3 py-2">
                        <input type="checkbox" aria-label={`Seleccionar ${i.label}`} checked={selected.has(i.key)} onChange={() => toggle(i.key)} />
                      </td>
                      <td className="px-3 py-2">
                        <p className="t-name text-[13px]">{i.label}</p>
                        <p className="t-note text-xs">
                          {i.casa} · en la lista: «{i.nombreLista}»
                        </p>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-stone">{i.costo ? formatPrice(i.costo) : "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatPrice(i.precio)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatPrice(i.sugerido)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {change >= 0 ? "▲ sube " : "▼ baja "}
                        {pct(change)}
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums ${below ? "font-semibold text-red-700" : ""}`}>
                        {below ? "⚠ bajo el costo" : margin === null ? "—" : `${Math.round(margin * 100)}%`}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => decide([i.key], "aprobar")}
                          className="rounded-full px-2.5 py-1 text-xs font-semibold text-olive-deep ring-1 ring-olive/30 hover:bg-olive/10 disabled:opacity-50"
                        >
                          ✓ Aprobar
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => decide([i.key], "descartar")}
                          className="ml-1 rounded-full px-2.5 py-1 text-xs font-semibold text-stone ring-1 ring-ink/10 hover:bg-ink/5 disabled:opacity-50"
                        >
                          ✕ Descartar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="t-note mt-2">Margen = (sugerido − costo) ÷ sugerido. Cada aprobación queda en el historial con tu nombre.</p>
        </>
      )}
    </section>
  );
}
