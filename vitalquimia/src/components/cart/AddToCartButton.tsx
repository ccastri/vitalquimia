"use client";

import { useCart } from "./CartProvider";

export function AddToCartButton({
  slug,
  variantId,
  label,
  name,
  variant = "solid",
  className = "",
}: {
  slug: string;
  variantId: string;
  label: string;
  name: string;
  variant?: "solid" | "quick";
  className?: string;
}) {
  const { add } = useCart();

  if (variant === "quick") {
    return (
      <button
        type="button"
        onClick={() => add(slug, variantId)}
        aria-label={`Añadir ${name}, ${label}, a la bolsa`}
        className={`flex h-11 w-11 items-center justify-center rounded-full border border-[#d7c4a6] bg-[#fffdf9] text-oak shadow-[0_8px_20px_rgba(58,44,34,0.12)] transition hover:-translate-y-0.5 hover:border-oak hover:bg-oak hover:text-cream ${className}`}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => add(slug, variantId)}
      className={`h-13 rounded-full bg-oak px-8 text-xs uppercase tracking-[0.22em] text-cream shadow-[0_14px_30px_rgba(107,74,46,0.18)] transition hover:bg-ink ${className}`}
    >
      Añadir a la bolsa
    </button>
  );
}
