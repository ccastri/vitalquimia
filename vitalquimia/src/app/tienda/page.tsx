import type { Metadata } from "next";
import { Suspense } from "react";
import { collections } from "@/lib/marketing";
import { ShopClient } from "./ShopClient";

// Título y descripción según la colección del enlace (?g=Dama, ?c=Kit…): así se ve bien
// al compartir en WhatsApp, Instagram o Facebook y en los resultados de búsqueda.
export async function generateMetadata({ searchParams }: PageProps<"/tienda">): Promise<Metadata> {
  const sp = await searchParams;
  const g = typeof sp.g === "string" ? sp.g : "";
  const c = typeof sp.c === "string" ? sp.c : "";
  const key = c === "Kit" ? "Kit" : g in collections ? (g as keyof typeof collections) : "todo";
  const col = collections[key];
  const title = key === "todo" ? "Tienda" : col.title;
  return {
    title,
    description: col.seo,
    openGraph: { title: `${title} · Vitalquimia`, description: col.seo, type: "website" },
  };
}

export default function ShopPage() {
  return (
    <div className="pb-8">
      <Suspense fallback={<ShopSkeleton />}>
        <ShopClient />
      </Suspense>
    </div>
  );
}

function ShopSkeleton() {
  return (
    <div className="mx-auto max-w-[88rem] animate-pulse px-4 pt-5 sm:px-6 lg:px-10" aria-label="Cargando catálogo">
      <div className="h-64 rounded-[1.75rem] bg-linen" />
      <div className="mt-10 grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="aspect-[3/4] rounded-2xl bg-linen" />
        ))}
      </div>
    </div>
  );
}
