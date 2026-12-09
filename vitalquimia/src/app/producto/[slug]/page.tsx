import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductCard } from "@/components/ProductCard";
import { getCatalog } from "@/lib/catalog";
import { describe, findProduct } from "@/lib/products";
import { ProductShowcase } from "./ProductShowcase";

export async function generateStaticParams() {
  return (await getCatalog()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/producto/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = findProduct(await getCatalog(), slug);
  if (!product) return {};
  return { title: `${product.name} · ${product.house}`, description: describe(product) };
}

export default function ProductPage({ params }: PageProps<"/producto/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[70vh] max-w-7xl px-4 py-10 sm:px-6 lg:px-10" />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

async function ProductContent({ params }: { params: PageProps<"/producto/[slug]">["params"] }) {
  const { slug } = await params;
  const products = await getCatalog();
  const product = findProduct(products, slug);
  if (!product) notFound();

  const related = products
    .filter((p) => p.slug !== product.slug && p.house === product.house && p.category === product.category)
    .slice(0, 4);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-10">
      <nav aria-label="Ruta" className="text-xs uppercase tracking-[0.2em] text-stone">
        <Link href="/" className="hover:text-bronze-deep">Inicio</Link>
        <span className="mx-2">/</span>
        <Link href="/tienda" className="hover:text-bronze-deep">Tienda</Link>
        <span className="mx-2">/</span>
        <Link href={`/tienda?h=${encodeURIComponent(product.house)}`} className="hover:text-bronze-deep">{product.house}</Link>
      </nav>

      <ProductShowcase
        product={product}
        intro={
          <>
            <p className="eyebrow text-bronze-deep">{product.house}</p>
            <h1 className="mt-3 font-display text-3xl leading-tight tracking-[0.04em] text-oak sm:text-4xl">
              {product.name}
            </h1>
            <p className="mt-2 font-serif text-xl italic text-stone">
              {product.category === "Kit" ? "Kit de regalo" : `Perfume ${product.gender.toLowerCase()}`}
            </p>
            <p className="mt-6 font-light leading-relaxed text-stone">{describe(product)}</p>
          </>
        }
        details={
          <dl className="mt-10 divide-y divide-sand border-y border-sand text-sm">
            <div className="flex justify-between py-4">
              <dt className="text-stone">Casa</dt>
              <dd>{product.house}</dd>
            </div>
            <div className="flex justify-between py-4">
              <dt className="text-stone">Para</dt>
              <dd>{product.gender}</dd>
            </div>
            <div className="flex justify-between py-4">
              <dt className="text-stone">Presentaciones</dt>
              <dd className="text-right">{product.variants.map((v) => v.label).join(" / ")}</dd>
            </div>
          </dl>
        }
      />

      {related.length ? (
        <section className="mt-24">
          <div className="border-b border-sand pb-5">
            <p className="eyebrow text-bronze-deep">De la misma casa</p>
            <h2 className="mt-3 font-display text-3xl tracking-[0.06em] text-oak">MÁS DE {product.house.toUpperCase()}</h2>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
