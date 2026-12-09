"use client";

import Link from "next/link";
import { ProductImage } from "@/components/ProductImage";
import { formatPrice } from "@/lib/site";
import { useCart } from "./CartProvider";

export function CartLines({ onNavigate }: { onNavigate?: () => void }) {
  const { lines, setQty, remove } = useCart();

  return (
    <ul className="divide-y divide-sand">
      {lines.map((line) => (
        <li key={`${line.slug}-${line.variantId}`} className="flex gap-4 py-5">
          <div className="flex h-24 w-20 shrink-0 items-center justify-center rounded-sm border border-sand bg-white">
            <ProductImage product={line.product} variant={line.variant} sizes="80px" className="h-20 w-16" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="eyebrow text-stone">{line.product.house}</p>
            <Link
              href={`/producto/${line.slug}`}
              onClick={onNavigate}
              className="font-serif text-xl leading-tight text-ink hover:text-bronze-deep"
            >
              {line.product.name}
            </Link>
            <p className="text-sm text-stone">
              {line.variant.label}
            </p>
            <div className="mt-auto flex items-center justify-between pt-2">
              <div className="flex items-center rounded-full border border-sand">
                <button
                  type="button"
                  onClick={() => setQty(line.slug, line.variantId, line.qty - 1)}
                  className="flex h-9 w-9 items-center justify-center text-lg text-oak hover:text-bronze-deep"
                  aria-label={`Quitar una unidad de ${line.product.name}`}
                >
                  −
                </button>
                <span className="w-6 text-center text-sm" aria-live="polite">
                  {line.qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty(line.slug, line.variantId, line.qty + 1)}
                  className="flex h-9 w-9 items-center justify-center text-lg text-oak hover:text-bronze-deep"
                  aria-label={`Añadir una unidad de ${line.product.name}`}
                >
                  +
                </button>
              </div>
              <span className="font-medium">{formatPrice(line.total)}</span>
            </div>
            <button
              type="button"
              onClick={() => remove(line.slug, line.variantId)}
              className="self-start text-xs text-stone underline underline-offset-4 hover:text-bronze-deep"
            >
              Eliminar
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
