"use client";

import { useState } from "react";
import { useCatalog } from "@/components/CatalogProvider";
import { toItem, track } from "@/lib/analytics";
import { findProduct } from "@/lib/products";
import { useCart } from "./CartProvider";

export function AddToCartButton({
  slug,
  variantId,
  label,
  name,
  variant = "solid",
  dark = false,
  className = "",
}: {
  slug: string;
  variantId: string;
  label: string;
  name: string;
  /** solid: ficha de producto · card: botón ancho de la tarjeta · quick: círculo "+" */
  variant?: "solid" | "card" | "quick";
  /** Sobre fondo oscuro (secciones tinta de la portada). */
  dark?: boolean;
  className?: string;
}) {
  const { add } = useCart();
  const products = useCatalog();
  const [added, setAdded] = useState(false);

  const product = findProduct(products, slug);
  const v = product?.variants.find((x) => x.id === variantId);

  if (v?.soldOut) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-md bg-linen px-4 text-[12px] font-semibold text-stone ${
          variant === "quick" ? "h-11" : variant === "card" ? "h-11 w-full" : "h-13 px-8"
        } ${className}`}
      >
        Agotado
      </span>
    );
  }

  const onAdd = () => {
    add(slug, variantId);
    if (product && v) track("add_to_cart", { value: v.price, items: [toItem(product, v)] });
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  };

  if (variant === "quick") {
    return (
      <button
        type="button"
        onClick={onAdd}
        aria-label={`Añadir ${name}, ${label}, a la bolsa`}
        className={`flex h-11 w-11 items-center justify-center rounded-full border border-[#d7c4a6] bg-[#fffdf9] text-oak shadow-[0_8px_20px_rgba(58,44,34,0.12)] transition hover:-translate-y-0.5 hover:border-oak hover:bg-oak hover:text-shell ${className}`}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    );
  }

  if (variant === "card") {
    return (
      <button
        type="button"
        onClick={onAdd}
        aria-label={`Añadir ${name}, ${label}, a la bolsa`}
        className={`flex h-11 w-full items-center justify-center gap-2 rounded-md text-sm font-semibold transition active:scale-[0.98] ${
          added ? "bg-olive text-shell" : dark ? "bg-bronze text-ink hover:bg-apricot" : "bg-ink text-shell hover:bg-oak"
        } ${className}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          {added ? (
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          ) : (
            <>
              <path d="M5 8h14l-1.2 12H6.2L5 8z" />
              <path d="M9 8V6.5a3 3 0 016 0V8" />
            </>
          )}
        </svg>
        {added ? "Añadido" : "Añadir"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onAdd}
      className={`h-13 rounded-md bg-ink px-8 text-sm font-semibold text-shell shadow-[0_14px_30px_rgba(107,74,46,0.18)] transition hover:bg-[#52463f] ${className}`}
    >
      {added ? "Añadido a la bolsa ✓" : "Añadir a la bolsa"}
    </button>
  );
}
