"use client";

import Link from "next/link";
import { ViewTransition, useEffect, useRef, useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import { toItem, track } from "@/lib/analytics";
import { fromPrice, type Product } from "@/lib/products";
import { formatPrice } from "@/lib/site";
import { morphName, toneOf } from "@/lib/tones";

/**
 * Carrusel horizontal de tarjetas grandes de color con paralaje: al deslizar, cada frasco se
 * desplaza y gira a distinta velocidad que su tarjeta, y la tarjeta central crece. Al tocar una
 * tarjeta, su bloque de color se transforma en la cabecera de la ficha (ViewTransition).
 */
export function ParallaxCarousel({
  products,
  title,
  note,
  listName,
}: {
  products: Product[];
  title: string;
  note?: string;
  listName: string;
}) {
  const scroller = useRef<HTMLUListElement>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;

    const update = () => {
      raf = 0;
      // Zona visible (sin el relleno lateral). Una tarjeta dentro de ella queda en reposo (d = 0);
      // solo se inclina la parte que se sale, así el primer cuadro arranca alineado.
      const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
      const left = el.scrollLeft + pad;
      const right = el.scrollLeft + el.clientWidth - pad;
      for (const card of Array.from(el.children) as HTMLElement[]) {
        const w = card.offsetWidth;
        const a = card.offsetLeft;
        const out = a < left - 1 ? (a - left) / w : a + w > right + 1 ? (a + w - right) / w : 0;
        // -1 (sale por la izquierda) … 0 (visible) … 1 (entra por la derecha)
        const d = Math.max(-1.4, Math.min(1.4, out));
        const bottle = card.querySelector<HTMLElement>("[data-bottle]");
        const copy = card.querySelector<HTMLElement>("[data-copy]");
        const face = card.querySelector<HTMLElement>("[data-face]");
        if (reduce) continue;
        if (bottle) bottle.style.transform = `translate3d(${d * -34}%, ${Math.abs(d) * 6}%, 0) rotate(${d * 14}deg)`;
        if (copy) copy.style.transform = `translate3d(${d * 22}%, 0, 0)`;
        if (copy) copy.style.opacity = String(1 - Math.min(Math.abs(d), 1) * 0.55);
        if (face) face.style.transform = `scale(${1 - Math.min(Math.abs(d), 1) * 0.07})`;
      }
      const max = el.scrollWidth - el.clientWidth;
      setProgress(max > 0 ? el.scrollLeft / max : 0);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [products]);

  const step = (dir: 1 | -1) => {
    const el = scroller.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (el && card) el.scrollBy({ left: dir * (card.offsetWidth + 16), behavior: "smooth" });
  };

  if (!products.length) return null;

  return (
    <section className="reveal mx-auto max-w-[1140px] pt-12 sm:pt-14" aria-roledescription="carrusel" aria-label={title}>
      <div className="flex items-end justify-between gap-4 px-4 sm:px-6">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="t-section">{title}</h2>
          {note ? <span className="t-note">{note}</span> : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={progress <= 0.001}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-ink/20 bg-white text-ink transition hover:border-ink disabled:opacity-30"
            aria-label="Anterior"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={progress >= 0.999}
            className="flex h-9 w-9 items-center justify-center rounded-md bg-ink text-shell transition hover:bg-[#52463f] disabled:opacity-30"
            aria-label="Siguiente"
          >
            →
          </button>
        </div>
      </div>

      <ul
        ref={scroller}
        className="flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto scroll-smooth px-4 pb-6 pt-8 [scrollbar-width:none] sm:scroll-px-6 sm:px-6 sm:[mask-image:linear-gradient(to_right,transparent,black_28px,black_calc(100%-28px),transparent)] [&::-webkit-scrollbar]:hidden"
      >
        {products.map((p, i) => {
          const tone = toneOf(p.slug);
          const href = `/producto/${p.slug}`;
          return (
            <li key={p.slug} className="w-[72%] shrink-0 snap-start sm:w-[300px]">
              <Link
                href={href}
                onClick={() => track("select_item", { item_list_name: listName, items: [{ ...toItem(p), index: i }] })}
                className="group block"
                aria-label={`${p.name} de ${p.house}, ${formatPrice(fromPrice(p))}`}
              >
                <div data-face className="origin-bottom will-change-transform">
                  <ViewTransition name={morphName(p.slug)} share="morph" default="none">
                    <div
                      className="relative isolate aspect-[4/5] overflow-visible rounded-[1.6rem] shadow-[0_18px_34px_-14px_rgba(58,50,45,0.35)]"
                      style={{ background: tone.vivid }}
                    >
                      <span
                        className="pointer-events-none absolute inset-0 rounded-[1.6rem] bg-[radial-gradient(circle_at_75%_70%,rgba(255,255,255,0.45),transparent_55%)]"
                        aria-hidden="true"
                      />
                      <span
                        className="pointer-events-none absolute bottom-[7%] right-[12%] h-[7%] w-[52%] rounded-[50%] bg-ink/25 blur-md"
                        aria-hidden="true"
                      />
                      <div data-copy className="relative z-10 p-5 will-change-transform">
                        <p className="t-kicker">{p.house}</p>
                        <p className="t-name mt-1 max-w-[80%] text-[1.35rem]">{p.name}</p>
                        <p className="t-price mt-1.5 text-sm text-ink/75">
                          {p.variants.length > 1 ? "Desde " : ""}
                          {formatPrice(fromPrice(p))}
                        </p>
                      </div>
                      <div
                        data-bottle
                        className="absolute -right-[3%] bottom-[9%] z-20 h-[62%] w-[74%] mix-blend-multiply will-change-transform"
                      >
                        <ProductImage product={p} sizes="(min-width: 640px) 260px, 60vw" className="h-full w-full" />
                      </div>
                      <span className="absolute bottom-4 left-5 z-30 inline-flex items-center gap-1.5 rounded-md bg-white/80 px-3 py-1.5 text-xs font-semibold text-ink transition group-hover:bg-white">
                        Ver detalle <span aria-hidden="true">→</span>
                      </span>
                    </div>
                  </ViewTransition>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mx-4 h-1 overflow-hidden rounded-full bg-ink/10 sm:mx-6" aria-hidden="true">
        <div className="h-full rounded-full bg-ink transition-[width] duration-150" style={{ width: `${12 + progress * 88}%` }} />
      </div>
    </section>
  );
}
