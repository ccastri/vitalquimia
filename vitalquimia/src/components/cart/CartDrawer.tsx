"use client";

import Link from "next/link";
import { useEffect } from "react";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { track } from "@/lib/analytics";
import { formatPrice, site, whatsappLink } from "@/lib/site";
import { inquiryMessage } from "@/lib/whatsapp-messages";
import { CartLines } from "./CartLines";
import { useCart } from "./CartProvider";

export function CartDrawer() {
  const { isOpen, close, lines, subtotal } = useCart();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [isOpen, close]);

  const remaining = Math.max(0, site.freeShippingFrom - subtotal);

  return (
    <div className={`fixed inset-0 z-50 ${isOpen ? "" : "pointer-events-none"}`} aria-hidden={!isOpen}>
      <div
        onClick={close}
        className={`absolute inset-0 bg-ink/30 transition-opacity duration-300 ${isOpen ? "opacity-100" : "opacity-0"}`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Tu bolsa"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-shell shadow-2xl transition-transform duration-300 ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex items-center justify-between border-b border-sand px-6 py-5">
          <h2 className="t-section">Tu bolsa</h2>
          <button
            type="button"
            onClick={close}
            className="flex h-10 w-10 items-center justify-center rounded-full text-oak hover:bg-linen"
            aria-label="Cerrar bolsa"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="t-name text-lg">Tu bolsa está vacía</p>
            <p className="text-sm text-stone">Descubre las esencias de las grandes casas.</p>
            <Link
              href="/tienda"
              onClick={close}
              className="mt-2 rounded-md bg-ink px-6 py-3 text-sm font-semibold text-shell hover:bg-[#52463f]"
            >
              Ver la tienda
            </Link>
          </div>
        ) : (
          <>
            <div className="px-6 pt-4">
              <p className="text-sm text-stone">
                {remaining > 0
                  ? `Te faltan ${formatPrice(remaining)} para el envío gratis.`
                  : "Tu pedido tiene envío gratis."}
              </p>
              <div className="mt-2 h-1 rounded-full bg-sand">
                <div
                  className="h-1 rounded-full bg-terracotta transition-all"
                  style={{ width: `${Math.min(100, (subtotal / site.freeShippingFrom) * 100)}%` }}
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6">
              <CartLines onNavigate={close} />
            </div>
            <footer className="border-t border-sand px-6 py-5">
              <div className="flex items-baseline justify-between">
                <span className="t-kicker">Subtotal</span>
                <span className="t-price text-xl text-ink">{formatPrice(subtotal)}</span>
              </div>
              <p className="mt-1 text-xs text-stone">Impuestos y envío se calculan al pagar.</p>
              <Link
                href="/carrito"
                onClick={close}
                className="mt-4 flex h-12 items-center justify-center rounded-md bg-ink text-sm font-semibold text-shell hover:bg-[#52463f]"
              >
                Finalizar compra
              </Link>
              <a
                href={whatsappLink(
                  inquiryMessage(lines.map((l) => ({ qty: l.qty, name: l.product.name, variant: l.variant.label }))),
                )}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("generate_lead", { method: "whatsapp_dudas_bolsa", value: subtotal })}
                className="mt-3 flex items-center justify-center gap-2 text-sm font-semibold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
              >
                <WhatsAppIcon className="h-4 w-4" /> ¿Dudas? Pregúntanos por WhatsApp
              </a>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
