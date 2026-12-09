import type { Metadata } from "next";
import { Suspense } from "react";
import { ShopClient } from "./ShopClient";

export const metadata: Metadata = {
  title: "Tienda",
  description: "Perfumes árabes y kits de regalo: Lattafa, Armaf, Afnan, Al Haramain, Orientica y más.",
};

export default function ShopPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-10">
      <div className="soft-panel rounded-[2rem] px-5 py-7 sm:px-8">
        <p className="eyebrow text-bronze-deep">Catálogo 2026</p>
        <h1 className="mt-3 font-display text-4xl tracking-[0.06em] text-oak sm:text-5xl">LA TIENDA</h1>
      </div>
      <Suspense fallback={<p className="mt-10 text-stone">Cargando catálogo…</p>}>
        <ShopClient />
      </Suspense>
    </div>
  );
}
