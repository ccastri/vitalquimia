"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCatalog } from "@/components/CatalogProvider";
import { ProductImage } from "@/components/ProductImage";
import { track } from "@/lib/analytics";
import { fromPrice, housesOf } from "@/lib/products";
import { formatPrice } from "@/lib/site";
import { toneOf } from "@/lib/tones";

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Buscador instantáneo: resultados mientras se escribe; Enter abre la tienda con la búsqueda. */
export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const products = useCatalog();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => input.current?.focus(), 30);
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.body.style.overflow = "";
    };
  }, [open]);

  const results = useMemo(() => {
    const term = norm(q.trim());
    if (!term) return [];
    return products
      .filter((p) => norm(`${p.name} ${p.house} ${p.gender} ${p.category}`).includes(term))
      .sort((a, b) => Number(norm(b.name).startsWith(term)) - Number(norm(a.name).startsWith(term)))
      .slice(0, 6);
  }, [products, q]);

  const fresh = useMemo(() => products.filter((p) => p.isNew && p.variants.some((v) => v.image)).slice(0, 4), [products]);
  const houses = useMemo(() => housesOf(products).filter((h) => h !== "Línea árabe"), [products]);

  const close = () => {
    setQ("");
    setActive(0);
    onClose();
  };
  const go = (href: string) => {
    close();
    router.push(href);
  };
  const submit = () => {
    const term = q.trim();
    if (!term) return;
    track("search", { search_term: term });
    if (results[active] && results.length) go(`/producto/${results[active].slug}`);
    else go(`/tienda?q=${encodeURIComponent(term)}`);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Buscar">
      <div className="absolute inset-0 animate-[fadeIn_0.2s_ease] bg-ink/45 backdrop-blur-sm" onClick={close} />
      <div className="relative mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-2xl animate-[dropIn_0.28s_cubic-bezier(0.22,1,0.36,1)] overflow-hidden rounded-2xl bg-shell shadow-2xl sm:mt-20">
        <div className="flex items-center gap-3 border-b border-ink/10 px-4 sm:px-5">
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-stone" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M20 20l-4-4" />
          </svg>
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              if (e.key === "Enter") submit();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, results.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              }
            }}
            placeholder="Busca un perfume o una casa: Khamrah, Yara, Armaf…"
            aria-label="Buscar perfumes"
            className="h-16 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-stone/70 focus:outline-none"
          />
          <button type="button" onClick={close} className="rounded-md border border-ink/15 px-2 py-1 text-[11px] font-semibold text-stone hover:text-ink">
            Esc
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-3 sm:p-4">
          {q.trim() ? (
            results.length ? (
              <ul className="space-y-1">
                {results.map((p, i) => (
                  <li key={p.slug}>
                    <Link
                      href={`/producto/${p.slug}`}
                      onClick={close}
                      onMouseEnter={() => setActive(i)}
                      className={`flex items-center gap-3 rounded-xl p-2 transition ${i === active ? "bg-white shadow-sm ring-1 ring-ink/10" : ""}`}
                    >
                      <span className="isolate flex h-14 w-14 shrink-0 items-center justify-center rounded-lg p-1.5" style={{ background: toneOf(p.slug).bg }}>
                        <ProductImage product={p} sizes="56px" className="h-full w-full" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="t-kicker block">{p.house}</span>
                        <span className="t-name block truncate text-[15px]">{p.name}</span>
                      </span>
                      <span className="t-price text-sm text-ink/75">{formatPrice(fromPrice(p))}</span>
                    </Link>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={() => go(`/tienda?q=${encodeURIComponent(q.trim())}`)} className="mt-2 w-full rounded-lg bg-ink px-4 py-3 text-sm font-semibold text-shell hover:bg-[#52463f]">
                    Ver todos los resultados de “{q.trim()}”
                  </button>
                </li>
              </ul>
            ) : (
              <div className="px-2 py-8 text-center">
                <p className="t-name text-base">No encontramos “{q.trim()}” en el catálogo</p>
                <p className="mt-1 text-xs text-stone">Prueba con otra palabra o pregúntanos: si no lo tenemos, te decimos si podemos conseguirlo.</p>
              </div>
            )
          ) : (
            <div className="space-y-5 p-1">
              {fresh.length ? (
                <div>
                  <p className="t-kicker mb-2">Nuevos lanzamientos</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {fresh.map((p) => (
                      <Link key={p.slug} href={`/producto/${p.slug}`} onClick={close} className="group rounded-xl bg-white p-2 ring-1 ring-ink/[0.06] transition hover:ring-ink/30">
                        <span className="isolate flex aspect-square items-center justify-center rounded-lg p-2" style={{ background: toneOf(p.slug).bg }}>
                          <ProductImage product={p} sizes="120px" className="h-full w-full transition group-hover:scale-105" />
                        </span>
                        <span className="t-name mt-1.5 block truncate text-[13px]">{p.name}</span>
                        <span className="t-price block text-xs text-ink/75">{formatPrice(fromPrice(p))}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
              <div>
                <p className="t-kicker mb-2">Buscar por casa</p>
                <div className="flex flex-wrap gap-1.5">
                  {houses.map((h) => (
                    <button key={h} type="button" onClick={() => go(`/tienda?h=${encodeURIComponent(h)}`)} className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-ink/10 hover:ring-ink/40">
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
