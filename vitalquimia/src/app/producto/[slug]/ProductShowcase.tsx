"use client";

import { useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import { AddToCartButton } from "@/components/cart/AddToCartButton";
import { retailPrice, type Product } from "@/lib/products";
import { formatPrice, whatsappLink } from "@/lib/site";

/** Gallery + presentation picker; the photo follows the selected caja/cofre. */
export function ProductShowcase({
  product,
  intro,
  details,
}: {
  product: Product;
  intro: React.ReactNode;
  details: React.ReactNode;
}) {
  const [variantId, setVariantId] = useState(product.variants[0].id);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];

  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-12 lg:gap-16">
      {/* Same framing as the shop cards: a soft cream frame around a white, rounded photo area */}
      <div className="relative rounded-[2.25rem] border border-[#ead8c1] bg-gradient-to-b from-[#fbf7f1] to-[#f2e8d8] p-2.5 shadow-[0_24px_48px_rgba(58,44,34,0.08)] lg:col-span-7">
        <div className="flex aspect-square items-center justify-center overflow-hidden rounded-[1.75rem] bg-white p-10 sm:p-16">
          <ProductImage
            product={product}
            variant={variant}
            sizes="(min-width: 1024px) 55vw, 90vw"
            priority
            className="h-full w-full"
          />
        </div>
        {product.isNew ? (
          <span className="absolute left-7 top-7 rounded-full border border-[#d5b58e] bg-[#fffaf2]/90 px-4 py-1.5 text-[11px] uppercase tracking-[0.22em] text-oak backdrop-blur-sm">
            Nuevo lanzamiento
          </span>
        ) : null}
      </div>

      <div className="lg:col-span-5">
        {intro}

        <div className="mt-8">
          <p className="text-3xl font-light text-ink">{formatPrice(retailPrice(variant))}</p>

          {product.variants.length > 1 ? (
            <fieldset className="mt-6">
              <legend className="eyebrow text-stone">Presentación</legend>
              <div className="mt-3 flex flex-wrap gap-2">
                {product.variants.map((v) => (
                  <label
                    key={v.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-full border px-5 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-bronze ${
                      v.id === variantId ? "border-oak bg-oak text-cream" : "border-sand text-ink hover:border-oak"
                    }`}
                  >
                    <input
                      type="radio"
                      name="variant"
                      value={v.id}
                      checked={v.id === variantId}
                      onChange={() => setVariantId(v.id)}
                      className="sr-only"
                    />
                    {v.label} · {formatPrice(retailPrice(v))}
                  </label>
                ))}
              </div>
              {product.variants.some((v) => v.presentation === "Cofre") ? (
                <p className="mt-3 text-xs text-stone">El cofre es la presentación de regalo.</p>
              ) : null}
            </fieldset>
          ) : (
            <p className="mt-2 text-sm text-stone">{variant.label}</p>
          )}

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <AddToCartButton slug={product.slug} variantId={variant.id} label={variant.label} name={product.name} className="flex-1" />
            <a
              href={whatsappLink(`Hola Vitalquimia, quiero saber más sobre ${product.name} (${variant.label}).`)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-13 items-center justify-center rounded-full border border-oak px-6 text-xs uppercase tracking-[0.22em] text-oak hover:bg-oak hover:text-cream"
            >
              Preguntar
            </a>
          </div>
        </div>

        {details}
      </div>
    </div>
  );
}
