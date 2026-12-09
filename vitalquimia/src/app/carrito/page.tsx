"use client";

import Link from "next/link";
import { CartLines } from "@/components/cart/CartLines";
import { useCart } from "@/components/cart/CartProvider";
import { formatPrice, site, whatsappLink } from "@/lib/site";

export default function CartPage() {
  const { lines, subtotal } = useCart();
  const shippingFree = subtotal >= site.freeShippingFrom;

  const orderMessage = [
    "Hola Vitalquimia, quiero hacer este pedido:",
    ...lines.map((l) => `• ${l.qty} × ${l.product.name} (${l.variant.label}) — ${formatPrice(l.total)}`),
    `Subtotal: ${formatPrice(subtotal)}`,
  ].join("\n");

  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-10">
      <h1 className="font-display text-4xl tracking-[0.06em] text-oak sm:text-5xl">TU BOLSA</h1>

      {lines.length === 0 ? (
        <div className="py-24 text-center">
          <p className="font-serif text-2xl italic text-oak">Tu bolsa está vacía</p>
          <Link
            href="/tienda"
            className="mt-6 inline-flex h-12 items-center rounded-full bg-oak px-7 text-xs uppercase tracking-[0.22em] text-cream hover:bg-ink"
          >
            Ver la tienda
          </Link>
        </div>
      ) : (
        <div className="mt-10 grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <CartLines />
          </div>
          <aside className="h-fit rounded-sm bg-linen p-8 lg:col-span-5">
            <h2 className="eyebrow text-stone">Resumen</h2>
            <dl className="mt-6 space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-stone">Subtotal</dt>
                <dd>{formatPrice(subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone">Envío</dt>
                <dd>{shippingFree ? "Gratis" : "Se calcula al confirmar"}</dd>
              </div>
            </dl>
            <div className="mt-6 flex items-baseline justify-between border-t border-sand pt-6">
              <span className="eyebrow text-stone">Total</span>
              <span className="text-2xl">{formatPrice(subtotal)}</span>
            </div>
            <a
              href={whatsappLink(orderMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 flex h-13 items-center justify-center rounded-full bg-oak text-xs uppercase tracking-[0.22em] text-cream hover:bg-ink"
            >
              Confirmar pedido por WhatsApp
            </a>
            <p className="mt-3 text-center text-xs text-stone">
              Te confirmamos disponibilidad, envío y forma de pago.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
