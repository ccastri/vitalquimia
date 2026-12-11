"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyCount, previewCount, type CountPreview } from "./actions";

/** Carga del conteo físico: vista previa con diferencias y luego «Aplicar» (spec 002, CA-11). */
export function CountUpload() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<Extract<CountPreview, { ok: true }> | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = (form: FormData) =>
    start(async () => {
      setMsg(null);
      const res = await previewCount(form);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setPreview(res);
    });

  const apply = () =>
    start(async () => {
      if (!preview) return;
      const res = await applyCount(preview.cambios);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setPreview(null);
      setMsg({
        ok: !res.conflictos.length,
        text: `✓ ${res.aplicados} presentaciones actualizadas.${res.conflictos.length ? ` ⚠ No se aplicaron: ${res.conflictos.join(" ")}` : ""}`,
      });
      router.refresh();
    });

  return (
    <div className="mt-4 text-sm">
      <form action={load} className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="conteo-archivo">
          Archivo de conteo
        </label>
        <input id="conteo-archivo" name="archivo" type="file" accept=".xlsx" required className="text-sm" />
        <button type="submit" disabled={pending} className="cta-secondary h-10 ring-1 ring-ink/10">
          {pending && !preview ? "Leyendo…" : "⬆ Cargar conteo"}
        </button>
      </form>

      {preview && (
        <div className="mt-4 rounded-lg bg-linen/50 p-4" role="status">
          <p className="font-semibold text-ink">
            {preview.cambios.length} cambian · {preview.iguales} sin cambios
            {preview.errores.length ? ` · ${preview.errores.length} con errores` : ""}
          </p>
          {preview.errores.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-red-700">
              {preview.errores.map((e) => (
                <li key={e}>✕ {e}</li>
              ))}
            </ul>
          )}
          {preview.cambios.length > 0 && (
            <ul className="mt-2 max-h-64 space-y-0.5 overflow-auto">
              {preview.cambios.map((c) => (
                <li key={c.sku}>
                  {c.nombre}: <span className="tabular-nums">{c.antes ?? "sin control"} → {c.despues}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={apply}
              disabled={pending || !preview.cambios.length || preview.errores.length > 0}
              className="cta-primary h-10 disabled:opacity-50"
            >
              {pending ? "Aplicando…" : "Aplicar conteo"}
            </button>
            <button type="button" onClick={() => setPreview(null)} className="cta-secondary h-10 ring-1 ring-ink/10">
              Cancelar
            </button>
          </div>
          {preview.errores.length > 0 && <p className="t-note mt-2">Corrige las filas con error y vuelve a cargar el archivo: no se aplica nada mientras haya errores.</p>}
        </div>
      )}
      {msg && <p className={`mt-3 ${msg.ok ? "text-olive-deep" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
