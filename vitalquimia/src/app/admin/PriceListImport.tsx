"use client";

import { useEffect, useState, useTransition } from "react";
import { loadSuggestions, type SuggestionsLoaded } from "./price-actions";

const MAX_BYTES = 900 * 1024;

/**
 * «Cargar Excel» → «Lista de precios»: un Excel con columnas «Perfume» y «precio» (el formato de
 * «Vitalquimia SAS.xlsx»). Se cruza con el catálogo y queda como precios sugeridos: nada cambia en la
 * tienda hasta que un administrador los apruebe en «Precios sugeridos».
 */
export function PriceListImport({ onClose, onLoaded }: { onClose: () => void; onLoaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Extract<SuggestionsLoaded, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  const upload = (f: File) => {
    setFile(f);
    setResult(null);
    setError("");
    if (f.size > MAX_BYTES) return setError("El archivo pesa más de 900 KB.");
    start(async () => {
      const data = new FormData();
      data.append("archivo", f);
      const res = await loadSuggestions(data).catch(() => ({ ok: false as const, error: "Revisa la conexión." }));
      if (!res.ok) return setError(res.error);
      setResult(res);
      onLoaded();
    });
  };

  const review = () => {
    onClose();
    requestAnimationFrame(() => document.getElementById("precios-sugeridos")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[2px]" onClick={() => !pending && onClose()}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Cargar lista de precios"
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-2xl overflow-y-auto bg-shell p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="t-kicker">Cargar Excel</p>
            <h2 className="t-display mt-2 text-3xl">Lista de precios</h2>
            <p className="t-note mt-1">
              Formato de «Vitalquimia SAS.xlsx»: una columna <strong>Perfume</strong> y otra <strong>precio</strong>. Los nombres se cruzan con
              el catálogo y quedan como <strong>precios sugeridos</strong>. La tienda no cambia hasta que los apruebes. Una lista nueva
              reemplaza las sugerencias que estén pendientes.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={pending} className="cta-secondary h-10 ring-1 ring-ink/10">
            ✕ Cerrar
          </button>
        </div>

        <label className="mt-6 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink/15 bg-white px-6 py-8 text-center transition hover:border-ink/40">
          <span className="t-name text-base">{file ? file.name : "Elige la lista de precios (.xlsx)"}</span>
          <span className="t-note">{pending ? "Cruzando con el catálogo…" : file ? "Haz clic para elegir otra" : "Máx. 900 KB"}</span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={pending}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
        </label>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 ring-1 ring-red-200">
            ⚠ {error}
          </p>
        )}

        {result && (
          <div className="mt-6 space-y-5">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["↺", "Por revisar", result.sugeridas],
                ["=", "Ya tenían ese precio", result.iguales],
                ["⚠", "Sin sugerencia", result.sinSugerencia.length],
                ["–", "No están en el catálogo", result.noEnCatalogo],
              ].map(([icon, label, n]) => (
                <li key={label} className="rounded-xl bg-white p-3 text-center shadow-[0_6px_20px_rgba(58,50,45,0.05)] ring-1 ring-ink/[0.06]">
                  <p className="t-price text-2xl">{n}</p>
                  <p className="t-note">
                    <span aria-hidden>{icon}</span> {label}
                  </p>
                </li>
              ))}
            </ul>
            {result.dudosos.length > 0 && (
              <section role="alert" className="rounded-xl bg-red-50 px-5 py-4 ring-1 ring-red-200">
                <h3 className="text-sm font-semibold text-red-700">
                  ⚠ {result.dudosos.length} precios no parecen en pesos y no se tomaron
                </h3>
                <p className="mt-1 text-xs text-red-700">
                  Parecen escritos en miles con decimales (p. ej. «$168,90» en vez de «$168.900»). Corrígelos en el Excel y vuelve a cargar
                  la lista.
                </p>
                <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto text-xs text-red-700">
                  {result.dudosos.map((d) => (
                    <li key={d.fila}>
                      Fila {d.fila} · {d.nombre}: «{d.valor}»
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {result.sinSugerencia.length > 0 && (
              <section className="rounded-xl border border-ink/[0.06] bg-white px-5 py-4">
                <h3 className="t-section text-[0.8rem] sm:text-[0.8rem]">⚠ No aparecen en la lista: su precio queda igual</h3>
                <ul className="t-note mt-2 max-h-60 list-disc overflow-y-auto pl-5">
                  {result.sinSugerencia.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </section>
            )}
            <p className="t-note">
              Los {result.noEnCatalogo} productos de la lista que no vendemos se ignoran. Para venderlos, créalos con «+ Nuevo producto» o
              con «Catálogo completo».
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={review} disabled={!result.sugeridas} className="cta-primary disabled:opacity-50">
                Revisar {result.sugeridas} precios sugeridos →
              </button>
              <span className="t-note">Ningún precio de la tienda cambió todavía.</span>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
