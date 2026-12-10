"use client";

import Link from "next/link";
import { ViewTransition, useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import { useCart } from "@/components/cart/CartProvider";
import { toItem, track } from "@/lib/analytics";
import { featured } from "@/lib/marketing";
import { fromPrice, type Product } from "@/lib/products";
import { formatPrice } from "@/lib/site";
import { morphName, toneOf } from "@/lib/tones";

/**
 * Tarjeta de catálogo: foto sobre bloque pastel, precio y nombre, selector caja/cofre y dos
 * acciones: "Comprar" (añade y abre la bolsa) y "Al carrito" (añade y sigue comprando).
 */
export function ProductCard({
  product,
  position,
  listName,
  morph = true,
}: {
  product: Product;
  /** Transición compartida hacia la ficha. Desactívela si el producto ya aparece en otro lugar de la página. */
  morph?: boolean;
  /** Aceptado por compatibilidad; la tarjeta es blanca y funciona sobre cualquier fondo. */
  dark?: boolean;
  /** Posición en la lista, para medir clics (select_item). */
  position?: number;
  listName?: string;
}) {
  const { add } = useCart();
  const [variantId, setVariantId] = useState(product.variants[0].id);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const multi = product.variants.length > 1;
  const href = `/producto/${product.slug}`;
  const tint = toneOf(product.slug);
  const isGift = product.category === "Kit" || variant.presentation === "Cofre" || variant.presentation === "Bolso";

  const badges = [
    variant.soldOut && { label: "Agotado", cls: "bg-white text-ink ring-1 ring-ink/20" },
    product.isNew && { label: "Nuevo", cls: "bg-ink text-shell" },
    featured.includes(product.slug) && { label: "Favorito", cls: "bg-terracotta text-white" },
    isGift && { label: product.category === "Kit" ? "Set de regalo" : "Para regalo", cls: "bg-white/85 text-ink" },
  ].filter(Boolean) as { label: string; cls: string }[];

  const onSelect = () =>
    track("select_item", { item_list_name: listName, items: [{ ...toItem(product, variant), index: position }] });

  const buy = (open: boolean) => {
    add(product.slug, variant.id, 1, { open });
    track("add_to_cart", { value: variant.price, items: [toItem(product, variant)] });
  };

  const meta = [
    product.category === "Kit" ? "Kit" : product.gender === "Unisex" ? "Unisex" : `Para ${product.gender === "Dama" ? "ella" : "él"}`,
    variant.ml ? `${variant.ml} ml` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="product-card flex h-full flex-col rounded-xl border border-ink/[0.06] bg-white p-3 shadow-[0_6px_20px_rgba(58,50,45,0.05)] sm:p-4">
      <Link
        href={href}
        onClick={onSelect}
        aria-label={`${product.name} de ${product.house}`}
        className="group relative block"
      >
        <PhotoBlock morph={morph} slug={product.slug} bg={tint.bg}>

        <div className="flex aspect-square items-center justify-center p-5 sm:p-7">
          <ProductImage
            product={product}
            variant={variant.image ? variant : undefined}
            sizes="(min-width: 1024px) 300px, (min-width: 640px) 45vw, 46vw"
            className="bottle h-full w-full"
          />
        </div>
        {badges.length ? (
          <span className="pointer-events-none absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
            {badges.map((b) => (
              <span key={b.label} className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${b.cls}`}>
                {b.label}
              </span>
            ))}
          </span>
        ) : null}
        <span className="absolute bottom-2.5 right-2.5 rounded-full bg-white/85 px-2.5 py-0.5 text-[10px] font-semibold text-ink opacity-0 transition group-hover:opacity-100">
          Ver detalle
        </span>
        </PhotoBlock>
      </Link>

      <div className="flex flex-1 flex-col px-1 pt-3.5">
        <p className="t-kicker">{product.house}</p>
        <h3 className="mt-1">
          <Link href={href} onClick={onSelect} className="t-name line-clamp-2 text-[15px] transition hover:text-ink/70 sm:text-base">
            {product.name}
          </Link>
        </h3>
        <p className="t-price mt-1 text-sm text-ink/75">
          {formatPrice(variant.price)}
          {multi && variant.price !== fromPrice(product) ? <span className="t-note ml-1.5">desde {formatPrice(fromPrice(product))}</span> : null}
        </p>
        <p className="t-note mt-0.5">{meta}</p>

        {multi ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Presentación de ${product.name}`}>
            {product.variants.map((v) => {
              const active = v.id === variantId;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setVariantId(v.id)}
                  className={`h-7 rounded-md border px-2.5 text-[11px] font-semibold transition ${
                    active ? "border-ink bg-ink text-shell" : "border-ink/15 text-stone hover:border-ink/50 hover:text-ink"
                  }`}
                >
                  {v.presentation ?? v.label}
                </button>
              );
            })}
          </div>
        ) : null}

        {variant.soldOut ? (
          <div className="mt-auto pt-4">
            <p className="rounded-md bg-linen px-2 py-2.5 text-center text-[12px] font-semibold text-stone">
              Agotado{multi ? " en esta presentación" : ""}
            </p>
          </div>
        ) : (
        <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
          <button
            type="button"
            onClick={() => buy(true)}
            className="rounded-md bg-ink px-2 py-2.5 text-[12px] font-semibold text-shell transition hover:bg-[#52463f]"
          >
            Comprar
          </button>
          <button
            type="button"
            onClick={() => buy(false)}
            aria-label={`Añadir ${product.name}, ${variant.label}, al carrito`}
            className="rounded-md px-2 py-2.5 text-[12px] font-semibold text-ink transition hover:brightness-95"
            style={{ background: tint.btn }}
          >
            Al carrito
          </button>
        </div>
        )}
      </div>
    </article>
  );
}

/** Bloque de color con la foto: es lo que "crece" hasta la cabecera de la ficha al navegar. */
function PhotoBlock({ morph, slug, bg, children }: { morph: boolean; slug: string; bg: string; children: React.ReactNode }) {
  const block = (
    <div className="relative isolate overflow-hidden rounded-lg" style={{ background: bg }}>
      {children}
    </div>
  );
  return morph ? (
    <ViewTransition name={morphName(slug)} share="morph" default="none">
      {block}
    </ViewTransition>
  ) : (
    block
  );
}
