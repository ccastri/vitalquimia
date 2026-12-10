"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useCatalog } from "@/components/CatalogProvider";
import { findProduct, retailPrice, type Product, type Variant } from "@/lib/products";

export type CartLine = { slug: string; variantId: string; qty: number };
export type ResolvedLine = CartLine & { product: Product; variant: Variant; unitPrice: number; total: number };

type CartContextValue = {
  lines: ResolvedLine[];
  count: number;
  subtotal: number;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** Añade a la bolsa. Con `open: false` no abre el panel y solo muestra el aviso. */
  add: (slug: string, variantId: string, qty?: number, opts?: { open?: boolean }) => void;
  toast: string | null;
  setQty: (slug: string, variantId: string, qty: number) => void;
  remove: (slug: string, variantId: string) => void;
  /** Vacía la bolsa (después de hacer un pedido). */
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = "vitalquimia-cart-v2";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const products = useCatalog();
  const [raw, setRaw] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // Restoring the cart from storage after hydration is the intended effect here.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setRaw(JSON.parse(saved));
    } catch {
      // Storage unavailable: start with an empty cart.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    } catch {
      // Ignore write failures (private mode, quota).
    }
  }, [raw, hydrated]);

  const add = useCallback((slug: string, variantId: string, qty = 1, opts?: { open?: boolean }) => {
    setRaw((prev) => {
      const existing = prev.find((l) => l.slug === slug && l.variantId === variantId);
      if (existing) {
        return prev.map((l) => (l === existing ? { ...l, qty: l.qty + qty } : l));
      }
      return [...prev, { slug, variantId, qty }];
    });
    if (opts?.open === false) {
      const name = findProduct(products, slug)?.name;
      setToast(name ? `${name} añadido a tu bolsa` : "Añadido a tu bolsa");
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 2600);
    } else setIsOpen(true);
  }, [products]);

  const setQty = useCallback((slug: string, variantId: string, qty: number) => {
    setRaw((prev) =>
      qty <= 0
        ? prev.filter((l) => !(l.slug === slug && l.variantId === variantId))
        : prev.map((l) => (l.slug === slug && l.variantId === variantId ? { ...l, qty } : l)),
    );
  }, []);

  const remove = useCallback((slug: string, variantId: string) => {
    setRaw((prev) => prev.filter((l) => !(l.slug === slug && l.variantId === variantId)));
  }, []);

  const value = useMemo<CartContextValue>(() => {
    const lines = raw.flatMap((line) => {
      const product = findProduct(products, line.slug);
      const variant = product?.variants.find((v) => v.id === line.variantId);
      if (!product || !variant || variant.soldOut) return []; // agotado o retirado: no entra al pedido
      const unitPrice = retailPrice(variant);
      return [{ ...line, product, variant, unitPrice, total: unitPrice * line.qty }];
    });
    return {
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      subtotal: lines.reduce((n, l) => n + l.total, 0),
      isOpen,
      toast,
      open: () => setIsOpen(true),
      close: () => setIsOpen(false),
      add,
      setQty,
      remove,
      clear: () => setRaw([]),
    };
  }, [products, raw, isOpen, toast, add, setQty, remove]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
