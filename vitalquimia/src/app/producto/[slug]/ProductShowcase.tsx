"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ViewTransition, useEffect, useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { useCart } from "@/components/cart/CartProvider";
import { toItem, track } from "@/lib/analytics";
import type { Product } from "@/lib/products";
import { formatPrice, site, whatsappLink } from "@/lib/site";
import { morphName, toneOf } from "@/lib/tones";

/**
 * Ficha de producto tipo app: cabecera de color (continúa la tarjeta que se tocó), nombre y
 * precio, descripción plegable, presentaciones como miniaturas, cantidad y compra. En móvil la
 * compra queda fija abajo.
 */
export function ProductShowcase({ product, description }: { product: Product; description: string }) {
  const router = useRouter();
  const { add } = useCart();
  const tone = toneOf(product.slug);
  const [variantId, setVariantId] = useState(product.variants[0].id);
  const [qty, setQty] = useState(1);
  const [more, setMore] = useState(false);
  const [shared, setShared] = useState(false);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const withPhotos = product.variants.filter((v) => v.image);
  const isGift = product.category === "Kit" || variant.presentation === "Cofre" || variant.presentation === "Bolso";
  const forShipping = Math.max(0, site.freeShippingFrom - variant.price * qty);
  const ask = whatsappLink(`Hola Vitalquimia, quiero saber más sobre ${product.name} (${variant.label}).`);

  useEffect(() => {
    track("view_item", { value: product.variants[0].price, items: [toItem(product)] });
  }, [product]);

  const buy = () => {
    if (variant.soldOut) return;
    add(product.slug, variant.id, qty);
    track("add_to_cart", { value: variant.price * qty, items: [toItem(product, variant, qty)] });
  };

  const share = async () => {
    const url = window.location.href;
    const text = `${product.name} de ${product.house} · ${formatPrice(variant.price)} en Vitalquimia`;
    const native = typeof navigator.share === "function";
    track("share", { method: native ? "nativo" : "copiar", item_id: product.slug });
    try {
      if (native) await navigator.share({ title: product.name, text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } catch {
      // El usuario canceló el diálogo de compartir.
    }
  };

  const back = () => (window.history.length > 1 ? router.back() : router.push("/tienda"));

  return (
    <div className="lg:grid lg:grid-cols-12 lg:gap-12">
      {/* Cabecera de color: el bloque de la tarjeta crece hasta aquí */}
      <div className="relative -mx-4 sm:mx-0 lg:sticky lg:top-24 lg:col-span-6 lg:self-start">
        <ViewTransition name={morphName(product.slug)} share="morph" default="none">
          <div className="product-hero relative isolate overflow-hidden" style={{ background: tone.vivid }}>
            <span
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_60%,rgba(255,255,255,0.5),transparent_60%)]"
              aria-hidden="true"
            />
            <div className="relative flex aspect-[5/4] items-center justify-center px-10 pb-12 pt-16 sm:aspect-square sm:p-16">
              <div className="animate-float h-full w-full mix-blend-multiply">
                <ProductImage
                  product={product}
                  variant={variant.image ? variant : undefined}
                  sizes="(min-width: 1024px) 520px, 90vw"
                  priority
                  className="h-full w-full"
                />
              </div>
            </div>
          </div>
        </ViewTransition>

        <div className="absolute inset-x-4 top-4 flex items-center justify-between sm:inset-x-5 sm:top-5">
          <button
            type="button"
            onClick={back}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/80 text-ink backdrop-blur transition hover:bg-white"
            aria-label="Volver"
          >
            ←
          </button>
          <button
            type="button"
            onClick={share}
            className="flex h-10 items-center gap-2 rounded-full bg-white/80 px-4 text-xs font-semibold text-ink backdrop-blur transition hover:bg-white"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 3v12M7.5 7.5L12 3l4.5 4.5M5 13v6h14v-6" />
            </svg>
            {shared ? "Enlace copiado" : "Compartir"}
          </button>
        </div>
      </div>

      {/* Detalle */}
      <div className="pt-6 lg:col-span-6 lg:pt-2">
        <div className="rise">
          <p className="t-kicker">
            <Link href={`/tienda?h=${encodeURIComponent(product.house)}`} className="hover:underline">
              {product.house}
            </Link>
          </p>
          <div className="mt-1 flex items-start justify-between gap-4">
            <h1 className="t-display text-[2rem] sm:text-[2.6rem]">{product.name}</h1>
            <p className="t-price shrink-0 pt-1.5 text-xl text-ink sm:text-2xl">{formatPrice(variant.price)}</p>
          </div>
          <p className="t-note mt-1.5 text-sm">
            {product.category === "Kit" ? "Kit de regalo" : product.gender === "Unisex" ? "Unisex" : `Para ${product.gender === "Dama" ? "ella" : "él"}`}
            {variant.ml ? ` · ${variant.ml} ml` : ""}
            {variant.presentation ? ` · ${variant.presentation}` : ""}
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {product.isNew ? <span className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-shell">Nuevo lanzamiento</span> : null}
            {isGift ? <span className="rounded-full bg-peach px-2.5 py-1 text-[11px] font-semibold text-ink">Listo para regalar</span> : null}
            <span className="rounded-full bg-vanilla px-2.5 py-1 text-[11px] font-semibold text-ink">Asesoría por WhatsApp</span>
          </div>

          <p className={`mt-5 text-sm leading-relaxed text-stone ${more ? "" : "line-clamp-2"}`}>{description}</p>
          <button
            type="button"
            onClick={() => setMore((m) => !m)}
            className="mt-1 text-xs font-semibold text-ink underline underline-offset-4"
          >
            {more ? "Ver menos" : "Ver más"}
          </button>
        </div>

        {/* Presentaciones: miniaturas (como los colores del video) y chips */}
        {product.variants.length > 1 ? (
          <fieldset className="rise mt-7" style={{ animationDelay: "70ms" }}>
            <legend className="t-kicker">Presentación</legend>
            {withPhotos.length > 1 ? (
              <div className="mt-3 flex gap-3">
                {withPhotos.map((v) => {
                  const active = v.id === variantId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVariantId(v.id)}
                      aria-pressed={active}
                      aria-label={`${v.label}, ${formatPrice(v.price)}`}
                      className={`isolate flex h-20 w-20 items-center justify-center rounded-xl p-2 transition ${
                        active ? "ring-2 ring-ink ring-offset-2 ring-offset-shell" : "ring-1 ring-ink/10 hover:ring-ink/40"
                      }`}
                      style={{ background: tone.bg }}
                    >
                      <ProductImage product={product} variant={v} sizes="80px" className="h-full w-full" />
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {product.variants.map((v) => {
                const active = v.id === variantId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVariantId(v.id)}
                    aria-pressed={active}
                    className={`h-10 rounded-md border px-4 text-sm font-semibold transition ${
                      active ? "border-ink bg-ink text-shell" : "border-ink/20 bg-white text-ink hover:border-ink"
                    }`}
                  >
                    {v.presentation ?? v.label} · {formatPrice(v.price)}
                  </button>
                );
              })}
            </div>
            {product.variants.some((v) => v.presentation === "Cofre") ? (
              <p className="mt-2 text-xs text-stone">El cofre es la presentación de regalo.</p>
            ) : null}
          </fieldset>
        ) : null}

        {/* Cantidad y compra */}
        <div className="rise mt-7" style={{ animationDelay: "140ms" }}>
          <div className="flex items-center gap-3">
            <div className="flex h-12 items-center rounded-md border border-ink/20 bg-white">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-full w-11 text-lg text-ink" aria-label="Quitar una unidad">
                −
              </button>
              <span className="w-8 text-center text-sm font-bold tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button type="button" onClick={() => setQty((q) => q + 1)} className="h-full w-11 text-lg text-ink" aria-label="Añadir una unidad">
                +
              </button>
            </div>
            <button
              type="button"
              onClick={buy}
              disabled={variant.soldOut}
              className="h-12 flex-1 rounded-md bg-ink text-sm font-semibold text-shell transition hover:bg-[#52463f] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-linen disabled:text-stone"
            >
              {variant.soldOut ? "Agotado · pregúntanos cuándo llega" : `Añadir a la bolsa · ${formatPrice(variant.price * qty)}`}
            </button>
          </div>
          <a
            href={ask}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("generate_lead", { method: "whatsapp", item_id: product.slug })}
            className="mt-3 flex h-12 items-center justify-center gap-2 rounded-md bg-white text-sm font-semibold text-ink ring-1 ring-ink/15 transition hover:ring-ink"
          >
            <WhatsAppIcon className="h-4 w-4 text-[#1f7a4d]" />
            Preguntar por WhatsApp
          </a>
          <p className="mt-3 text-xs text-stone">
            {forShipping > 0 ? (
              <>
                Te faltan <strong className="text-ink">{formatPrice(forShipping)}</strong> para el envío gratis.
              </>
            ) : (
              <strong className="text-ink">Este pedido tiene envío gratis.</strong>
            )}
          </p>
        </div>

        <ul className="rise mt-8 grid gap-3 sm:grid-cols-3" style={{ animationDelay: "210ms" }}>
          {[
            ["01 · Envío", `Gratis desde ${formatPrice(site.freeShippingFrom)}`],
            ["02 · Asesoría", "Te ayudamos a elegir por WhatsApp"],
            ["03 · Pedido", "Confirmamos disponibilidad y pago"],
          ].map(([t, d]) => (
            <li key={t} className="rounded-xl border border-ink/10 bg-white p-4">
              <span className="t-kicker">{t}</span>
              <p className="mt-1 text-xs leading-relaxed text-stone">{d}</p>
            </li>
          ))}
        </ul>
      </div>

      {/* Compra fija en móvil */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-shell/95 px-4 py-3 backdrop-blur sm:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <p className="t-note truncate">{product.name}</p>
            <p className="t-price text-base text-ink">{formatPrice(variant.price * qty)}</p>
          </div>
          <a
            href={ask}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-white text-[#1f7a4d] ring-1 ring-ink/15"
            aria-label="Preguntar por WhatsApp"
          >
            <WhatsAppIcon className="h-5 w-5" />
          </a>
          <button
            type="button"
            onClick={buy}
            disabled={variant.soldOut}
            className="h-11 shrink-0 rounded-md bg-ink px-5 text-sm font-semibold text-shell disabled:bg-linen disabled:text-stone"
          >
            {variant.soldOut ? "Agotado" : "Añadir a la bolsa"}
          </button>
        </div>
      </div>
    </div>
  );
}
