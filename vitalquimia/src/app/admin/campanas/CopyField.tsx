"use client";

import { useState } from "react";

/** Texto de solo lectura con botón para copiar (URL del feed, parámetros de URL de los anuncios). */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };
  return (
    <div className="mt-3">
      <p className="t-kicker">{label}</p>
      <div className="mt-1 flex gap-2">
        <input readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-md border border-ink/15 bg-linen/40 px-3 font-mono text-[12px] text-ink" aria-label={label} />
        <button type="button" onClick={copy} className="cta-secondary h-10 shrink-0 ring-1 ring-ink/10">
          {copied ? "✓ Copiado" : "Copiar"}
        </button>
      </div>
    </div>
  );
}
