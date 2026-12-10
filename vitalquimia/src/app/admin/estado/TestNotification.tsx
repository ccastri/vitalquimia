"use client";

import { useState, useTransition } from "react";
import { sendTestNotification } from "../actions";

export function TestNotification() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setResult(await sendTestNotification()))}
        className="rounded-md bg-ink px-3 py-2 text-[12px] font-semibold text-shell transition hover:bg-[#52463f] disabled:opacity-60"
      >
        {pending ? "Enviando…" : "Enviar aviso de prueba"}
      </button>
      {result && (
        <span role="status" className={`text-xs ${result.ok ? "text-olive-deep" : "font-semibold text-red-700"}`}>
          {result.ok ? "✓" : "⚠"} {result.text}
        </span>
      )}
    </div>
  );
}
