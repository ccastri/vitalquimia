import Link from "next/link";
import { ProductImage } from "@/components/ProductImage";
import { AddToCartButton } from "@/components/cart/AddToCartButton";
import { fromPrice, type Product } from "@/lib/products";
import { formatPrice } from "@/lib/site";

export function ProductCard({ product }: { product: Product }) {
  const first = product.variants[0];
  return (
    <article className="group flex flex-col">
      <div className="relative overflow-hidden rounded-[1.75rem] border border-[#ead8c1] bg-gradient-to-b from-[#fbf7f1] to-[#f2e8d8] p-2 shadow-[0_18px_36px_rgba(58,44,34,0.08)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_48px_rgba(58,44,34,0.12)]">
        <Link href={`/producto/${product.slug}`} className="block" aria-label={product.name}>
          <div className="flex aspect-[4/5] items-end justify-center overflow-hidden rounded-[1.25rem] bg-white px-6 pb-8 pt-10 transition duration-500 group-hover:scale-[1.02]">
            <ProductImage product={product} sizes="(min-width: 1024px) 22vw, 45vw" className="h-[82%] w-full" />
          </div>
        </Link>
        {product.isNew || product.category === "Kit" ? (
          <span className="absolute left-5 top-5 rounded-full border border-[#d5b58e] bg-[#fffaf2]/90 px-3 py-1 text-[10px] uppercase tracking-[0.2em] text-oak backdrop-blur-sm">
            {product.isNew ? "Nuevo" : "Kit"}
          </span>
        ) : null}
        <AddToCartButton
          slug={product.slug}
          variantId={first.id}
          label={first.label}
          name={product.name}
          variant="quick"
          className="absolute bottom-5 right-5"
        />
      </div>
      <div className="mt-4 flex flex-col gap-1 px-1">
        <p className="eyebrow text-stone">{product.house}</p>
        <Link href={`/producto/${product.slug}`} className="font-serif text-2xl leading-tight text-ink hover:text-bronze-deep line-clamp-2">
          {product.name}
        </Link>
        <p className="font-serif text-base italic text-stone">
          {product.gender} · {product.variants.map((v) => v.presentation ?? v.label).join(" / ")}
        </p>
        <p className="mt-1 text-sm">
          {product.variants.length > 1 ? <span className="text-stone">Desde </span> : null}
          <span className="font-medium">{formatPrice(fromPrice(product))}</span>
        </p>
      </div>
    </article>
  );
}
