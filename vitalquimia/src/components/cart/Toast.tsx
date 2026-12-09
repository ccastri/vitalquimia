"use client";

import { useCart } from "./CartProvider";

/** Aviso breve al añadir a la bolsa sin abrir el panel. */
export function Toast() {
  const { toast, open } = useCart();
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 transition-all duration-300 sm:bottom-8 ${
        toast ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      {toast ? (
        <div className="flex items-center gap-3 rounded-full bg-ink py-2 pl-4 pr-2 text-xs font-medium text-shell shadow-lg">
          <span className="h-2 w-2 rounded-full bg-[#e5b54f]" aria-hidden="true" />
          {toast}
          <button type="button" onClick={open} className="rounded-full bg-white/15 px-3 py-1 font-semibold hover:bg-white/25">
            Ver bolsa
          </button>
        </div>
      ) : null}
    </div>
  );
}
