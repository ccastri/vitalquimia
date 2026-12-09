"use client";

import Link from "next/link";
import { useState } from "react";
import { Monogram, Wordmark } from "@/components/brand";
import { useCatalog } from "@/components/CatalogProvider";
import { useCart } from "@/components/cart/CartProvider";

const nav = [
  { href: "/tienda", label: "Tienda" },
  { href: "/tienda?c=Kit", label: "Kits" },
  { href: "/#casas", label: "Casas" },
  { href: "/#asesoria", label: "Asesoría" },
];

export function Header() {
  const { count, open } = useCart();
  // Hide the Kits link while no kit is visible in the catalog.
  const hasKits = useCatalog().some((p) => p.category === "Kit");
  const links = hasKits ? nav : nav.filter((item) => !item.href.includes("c=Kit"));
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40">
      <div className="bg-[linear-gradient(135deg,_#6b4a2e_0%,_#8c5b3f_38%,_#5a3e2c_100%)] px-4 py-2 text-center text-[11px] uppercase tracking-[0.24em] text-cream shadow-[0_8px_24px_rgba(58,44,34,0.12)]">
        Perfumería árabe · Envío rápido · Asesoría personalizada
      </div>
      <div className="border-b border-[#e9d9be] bg-[#fffdf9]/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-11 w-11 items-center justify-center text-oak md:hidden"
            aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={menuOpen}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>

          <Link href="/" className="flex items-center gap-3" aria-label="Vitalquimia, inicio">
            <Monogram className="h-9 w-9 text-oak" />
            <Wordmark className="hidden text-lg sm:inline" />
          </Link>

          <nav className="hidden items-center gap-8 md:flex" aria-label="Principal">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-xs uppercase tracking-[0.22em] text-stone transition hover:text-bronze-deep"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <button
            type="button"
            onClick={open}
            className="relative flex h-11 items-center gap-2 rounded-full px-3 text-oak hover:bg-linen"
            aria-label={`Abrir bolsa, ${count} ${count === 1 ? "artículo" : "artículos"}`}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
              <path d="M5 8h14l-1.2 12H6.2L5 8z" />
              <path d="M9 8V6.5a3 3 0 016 0V8" />
            </svg>
            <span className="hidden text-xs uppercase tracking-[0.2em] sm:inline">Bolsa</span>
            {count > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-bronze px-1 text-[11px] font-medium text-ink">
                {count}
              </span>
            ) : null}
          </button>
        </div>

        {menuOpen ? (
          <nav className="border-t border-sand px-4 pb-4 md:hidden" aria-label="Móvil">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="block border-b border-sand py-4 text-sm uppercase tracking-[0.2em] text-stone"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>
    </header>
  );
}
