"use client";

import { useEffect, useState, useTransition } from "react";
import type { CatalogRow } from "@/lib/catalog-rows";
import { applyCatalogImport, previewCatalogImport, type ImportPreview } from "./catalog-import-actions";

const MAX_BYTES = 900 * 1024;

/**
 * Carga masiva: el operador sube el Excel descargado y editado, ve qué se crea, qué cambia y qué
 * tiene errores, y solo entonces aplica. Nada se guarda en la vista previa.
 */
export function BulkImport({ onClose, onApplied }: { onClose: () => void; onApplied: (rows: CatalogRow[], text: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Extract<ImportPreview, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  const form = (extra?: Record<string, string>) => {
    const data = new FormData();
    data.append("archivo", file!);
    for (const [k, v] of Object.entries(extra ?? {})) data.append(k, v);
    return data;
  };

  const check = (f: File) => {
    setFile(f);
    setPreview(null);
    setError("");
    if (f.size > MAX_BYTES) return setError("El archivo pesa más de 900 KB: quita imágenes o formatos pegados y vuelve a guardarlo.");
    start(async () => {
      const data = new FormData();
      data.append("archivo", f);
      const res = await previewCatalogImport(data);
      if (res.ok) setPreview(res);
      else setError(res.error);
    });
  };

  const apply = () =>
    start(async () => {
      if (!file || !preview) return;
      const res = await applyCatalogImport(form({ etag: preview.etag }));
      if (res.ok) {
        onApplied(res.rows, `Catálogo actualizado desde Excel: ${res.nuevas} nuevas y ${res.cambios} con cambios.`);
        return;
      }
      setError(res.error);
      if (res.stale) {
        // Otro cambio entró en medio: se vuelve a calcular la vista previa con el catálogo actual.
        const again = await previewCatalogImport(form());
        setPreview(again.ok ? again : null);
      }
    });

  const plan = preview?.plan;
  const changes = plan ? plan.nuevas.length + plan.cambios.length : 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[2px]" onClick={() => !pending && onClose()}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Cargar catálogo desde Excel"
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-2xl overflow-y-auto bg-shell p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="t-kicker">Cambios en masa</p>
            <h2 className="t-display mt-2 text-3xl">Cargar Excel</h2>
            <p className="t-note mt-1">
              Usa el archivo de «Descargar Excel», cámbialo y súbelo aquí. Antes de guardar verás qué se crea y qué cambia. No se borra
              nada: para ocultar un producto pon activo = NO.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={pending} className="cta-secondary h-10 ring-1 ring-ink/10">
            ✕ Cerrar
          </button>
        </div>

        <label className="mt-6 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink/15 bg-white px-6 py-8 text-center transition hover:border-ink/40">
          <span className="t-name text-base">{file ? file.name : "Elige el archivo .xlsx"}</span>
          <span className="t-note">{pending && !preview ? "Revisando el archivo…" : file ? "Haz clic para elegir otro" : "Máx. 900 KB"}</span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={pending}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) check(f);
              e.target.value = "";
            }}
          />
        </label>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 ring-1 ring-red-200">
            ⚠ {error}
          </p>
        )}

        {plan && (
          <div className="mt-6 space-y-5">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["+", "Nuevas", plan.nuevas.length],
                ["↺", "Con cambios", plan.cambios.length],
                ["=", "Sin cambios", plan.sinCambios],
                ["⚠", "Con errores", plan.errores.length],
              ].map(([icon, label, n]) => (
                <li
                  key={label}
                  className={`rounded-xl bg-white p-3 text-center shadow-[0_6px_20px_rgba(58,50,45,0.05)] ring-1 ${
                    label === "Con errores" && Number(n) > 0 ? "ring-red-300" : "ring-ink/[0.06]"
                  }`}
                >
                  <p className="t-price text-2xl">{n}</p>
                  <p className="t-note">
                    <span aria-hidden>{icon}</span> {label}
                  </p>
                </li>
              ))}
            </ul>
            {plan.noIncluidas > 0 && (
              <p className="t-note">{plan.noIncluidas} presentaciones del catálogo no vienen en el archivo: quedan como están.</p>
            )}

            {plan.errores.length > 0 && (
              <Section title={`⚠ Errores (${plan.errores.length}) — corrígelos en el Excel y vuelve a cargarlo`}>
                {plan.errores.map((e) => (
                  <li key={e.fila} className="py-2">
                    <span className="t-name text-[13px]">
                      Fila {e.fila} · {e.label}
                    </span>
                    <p className="text-xs font-semibold text-red-700">{e.error}</p>
                  </li>
                ))}
              </Section>
            )}
            {plan.cambios.length > 0 && (
              <Section title={`↺ Cambios (${plan.cambios.length})`}>
                {plan.cambios.map((c) => (
                  <li key={c.fila} className="py-2">
                    <span className="t-name text-[13px]">{c.label}</span>
                    <ul className="t-note mt-0.5">
                      {c.detalle.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </Section>
            )}
            {plan.nuevas.length > 0 && (
              <Section title={`+ Nuevas (${plan.nuevas.length})`}>
                {plan.nuevas.map((n) => (
                  <li key={n.fila} className="t-name py-2 text-[13px]">
                    {n.label} <span className="t-note">· fila {n.fila}</span>
                  </li>
                ))}
              </Section>
            )}

            <div className="sticky bottom-0 -mx-6 flex flex-wrap items-center gap-3 border-t border-ink/10 bg-shell/95 px-6 py-4 backdrop-blur sm:-mx-8 sm:px-8">
              <button
                type="button"
                onClick={apply}
                disabled={pending || plan.errores.length > 0 || changes === 0}
                className="cta-primary disabled:opacity-50"
              >
                {pending ? "Aplicando…" : changes ? `Aplicar ${changes} ${changes === 1 ? "cambio" : "cambios"}` : "Sin cambios"}
              </button>
              <span className="t-note">
                {plan.errores.length
                  ? "No se aplica nada mientras haya errores."
                  : "Se guarda todo de una vez y queda en el historial con tu nombre."}
              </span>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-ink/[0.06] bg-white px-5 py-4 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
      <h3 className="t-section text-[0.8rem] sm:text-[0.8rem]">{title}</h3>
      <ul className="mt-2 max-h-80 divide-y divide-ink/[0.06] overflow-y-auto">{children}</ul>
    </section>
  );
}
