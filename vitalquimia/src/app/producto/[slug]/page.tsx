import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ParallaxCarousel } from "@/components/ParallaxCarousel";
import { getCatalog } from "@/lib/catalog";
import { describe, findProduct } from "@/lib/products";
import { site } from "@/lib/site";
import { ProductShowcase } from "./ProductShowcase";

export async function generateStaticParams() {
  return (await getCatalog()).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/producto/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = findProduct(await getCatalog(), slug);
  if (!product) return {};
  const title = `${product.name} · ${product.house}`;
  const image = product.variants.find((v) => v.image)?.image;
  // Vista previa al compartir por WhatsApp, Instagram o Facebook.
  return {
    title,
    description: describe(product),
    openGraph: { title, description: describe(product), type: "website", images: image ? [image] : undefined },
  };
}

export default function ProductPage({ params }: PageProps<"/producto/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[70vh] max-w-[1140px] px-4 py-10 sm:px-6" />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

async function ProductContent({ params }: { params: PageProps<"/producto/[slug]">["params"] }) {
  const { slug } = await params;
  const products = await getCatalog();
  const product = findProduct(products, slug);
  if (!product) notFound();

  const sameHouse = products.filter((p) => p.slug !== product.slug && p.house === product.house && p.category === product.category);
  const sameGender = products.filter(
    (p) => p.slug !== product.slug && p.gender === product.gender && p.category === product.category && !sameHouse.includes(p),
  );
  const related = [...sameHouse, ...sameGender].filter((p) => p.variants.some((v) => v.image)).slice(0, 8);

  // Datos estructurados de producto para buscadores (precio y moneda reales del catálogo).
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    brand: { "@type": "Brand", name: product.house },
    description: describe(product),
    image: product.variants.map((v) => v.image).filter(Boolean),
    offers: product.variants.map((v) => ({
      "@type": "Offer",
      name: v.label,
      price: v.price,
      priceCurrency: site.currency,
      availability: "https://schema.org/InStock",
    })),
  };

  return (
    <div className="mx-auto max-w-[1140px] px-4 pb-28 pt-4 sm:px-6 sm:pb-10 sm:pt-7">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Ruta" className="t-note mb-4 hidden sm:block">
        <Link href="/" className="hover:text-ink">Inicio</Link>
        <span className="mx-2">/</span>
        <Link href="/tienda" className="hover:text-ink">Tienda</Link>
        <span className="mx-2">/</span>
        <Link href={`/tienda?h=${encodeURIComponent(product.house)}`} className="hover:text-ink">{product.house}</Link>
        <span className="mx-2">/</span>
        <span className="text-ink">{product.name}</span>
      </nav>

      <ProductShowcase product={product} description={describe(product)} />

      {related.length ? (
        <div className="-mx-4 sm:-mx-6">
          <ParallaxCarousel
            products={related}
            title={sameHouse.length ? `Más de ${product.house}` : "También te puede gustar"}
            note={`(${related.length} esencias)`}
            listName="Ficha · relacionados"
          />
        </div>
      ) : null}
    </div>
  );
}
