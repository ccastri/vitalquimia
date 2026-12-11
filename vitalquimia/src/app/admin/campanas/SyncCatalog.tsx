"use client";

import { useState, useTransition } from "react";
import type { SyncResult } from "@/lib/meta-catalog";
import { syncCatalogNow } from "./actions";

const STATE: Record<string, string> = {
  finished: "✓ Meta ya lo procesó",
  in_progress: "… Meta lo está procesando (tarda unos minutos)",
  started: "… Meta lo está procesando (tarda unos minutos)",
};

/** Botón «Sincronizar ahora» y resultado del último envío del catálogo a Meta. */
export function SyncCatalog() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = () =>
    start(async () => {
      setError(null);
      const res = await syncCatalogNow();
      if (res.ok) setResult(res.result);
      else setError(res.error);
    });

  return (
    <div className="mt-4 text-sm">
      <button type="button" onClick={run} disabled={pending} className="cta-primary h-10 disabled:opacity-60">
        {pending ? "Sincronizando…" : "⟳ Sincronizar ahora"}
      </button>
      {error && <p className="mt-3 text-red-700">✕ {error}</p>}
      {result && (
        <div className="mt-3 space-y-1.5 text-ink/85" role="status">
          <p>
            ✓ {result.enviados} productos enviados{result.borrados ? ` · ${result.borrados} quitados de Meta` : ""}.{" "}
            {STATE[result.estado] ?? `Estado en Meta: ${result.estado}`}
          </p>
          {result.problemas.length > 0 && (
            <details>
              <summary className="cursor-pointer font-semibold text-ink">⚠ {result.problemas.length} sin enviar</summary>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto">
                {result.problemas.map((p) => (
                  <li key={p.id}>
                    {p.nombre} — <span className="text-stone">{p.problema}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {result.errores.length > 0 && (
            <details>
              <summary className="cursor-pointer font-semibold text-red-700">✕ {result.errores.length} rechazados por Meta</summary>
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto">
                {result.errores.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
