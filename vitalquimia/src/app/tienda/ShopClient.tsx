"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCatalog } from "@/components/CatalogProvider";
import { ProductCard } from "@/components/ProductCard";
import { CampaignHero } from "@/components/CampaignHero";
import { ParallaxCarousel } from "@/components/ParallaxCarousel";
import { toItem, track } from "@/lib/analytics";
import { adviceTileEvery, campaigns, collections, priceRanges } from "@/lib/marketing";
import { fromPrice, genders, housesOf, type Gender } from "@/lib/products";
import { whatsappLink } from "@/lib/site";
import { FilterPanel } from "./FilterPanel";
import { activeCount, applyFilters, readFilters, type FilterKey, type Sort } from "./filters";

const PAGE = 24;

const sorts: { value: Sort; label: string }[] = [
  { value: "relevancia", label: "Recomendados" },
  { value: "precio-asc", label: "Precio: menor a mayor" },
  { value: "precio-desc", label: "Precio: mayor a menor" },
  { value: "nombre", label: "Nombre A–Z" },
];

export function ShopClient() {
  const products = useCatalog();
  const params = useSearchParams();
  const router = useRouter();
  const filters = readFilters(params);
  const [query, setQuery] = useState(filters.q);
  const [limit, setLimit] = useState(PAGE);
  const [sheetOpen, setSheetOpen] = useState(false);

  const push = (next: URLSearchParams) => {
    setLimit(PAGE);
    router.replace(`/tienda${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  const set = (key: FilterKey | "o", value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    push(next);
  };
  /** Pestañas rápidas: reemplazan "para" y "tipo" de una vez. */
  const setTab = (g: string, c: string) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of [["g", g], ["c", c]] as const) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    push(next);
  };
  const clearAll = () => {
    setQuery("");
    const next = new URLSearchParams();
    // Conserva promo y UTM: son de la campaña, no filtros.
    params.forEach((v, k) => (k === "promo" || k.startsWith("utm_")) && next.set(k, v));
    push(next);
  };

  // Búsqueda: actualiza la URL al dejar de escribir.
  useEffect(() => {
    if (query === filters.q) return;
    const t = setTimeout(() => {
      set("q", query.trim());
      if (query.trim().length > 2) track("search", { search_term: query.trim() });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const results = useMemo(() => applyFilters(products, filters), [products, params]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = results.slice(0, limit);

  const collection = collections[(filters.c === "Kit" ? "Kit" : (filters.g as Gender)) || "todo"] ?? collections.todo;
  const campaign = campaigns[params.get("promo") ?? ""];
  const showcase = results.filter((p) => p.variants.some((v) => v.image)).slice(0, 3);
  // Destacados de la colección en carrusel (solo cuando hay suficientes y no se está buscando).
  const highlights =
    !filters.q && results.length > 8 ? results.filter((p) => p.variants.some((v) => v.image)).slice(0, 8) : [];
  const inCarousel = new Set(highlights.map((p) => p.slug));
  const minPrice = results.length ? Math.min(...results.map(fromPrice)) : 0;
  const houseList = housesOf(products).filter((h) => h !== "Línea árabe");

  // Medición: lista vista cada vez que cambian los filtros.
  const listKey = params.toString();
  const lastList = useRef("");
  useEffect(() => {
    if (lastList.current === listKey) return;
    lastList.current = listKey;
    track("view_item_list", { item_list_name: collection.title, items: visible.slice(0, 12).map((p) => toItem(p)) });
  }, [listKey, collection.title, visible]);

  const chips = [
    filters.g && { key: "g" as const, label: genders.find((g) => g.name === filters.g)?.label ?? filters.g },
    filters.c && { key: "c" as const, label: filters.c === "Kit" ? "Kits y sets" : "Perfumes" },
    filters.h && { key: "h" as const, label: filters.h },
    filters.p && { key: "p" as const, label: priceRanges.find((r) => r.id === filters.p)?.label ?? filters.p },
    filters.pr && { key: "pr" as const, label: filters.pr },
    filters.n && { key: "n" as const, label: "Nuevos" },
    filters.q && { key: "q" as const, label: `“${filters.q}”` },
  ].filter(Boolean) as { key: FilterKey; label: string }[];

  const tabs = [
    { label: "Todo", g: "", c: "" },
    ...genders.map((g) => ({ label: g.label, g: g.name, c: "" })),
    { label: "Kits de regalo", g: "", c: "Kit" },
  ];

  const filtersCount = activeCount(filters);

  return (
    <>
      {/* Campaña (?promo=) */}
      {campaign ? (
        <div className="mx-auto max-w-[1140px] px-4 pt-5 sm:px-6">
          <div className="flex flex-col gap-3 rounded-xl bg-ink px-5 py-4 text-shell sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <p>
              <span className="t-section text-sm text-shell">{campaign.title}</span>
              <span className="mt-1 block text-sm text-sand sm:ml-3 sm:mt-0 sm:inline">{campaign.text}</span>
            </p>
            {campaign.cta ? (
              <Link href={campaign.cta.href} className="shrink-0 self-start rounded-md bg-peach px-4 py-2 text-xs font-semibold text-ink hover:bg-white sm:self-auto">
                {campaign.cta.label}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <CampaignHero
        eyebrow={`${collection.eyebrow} · ${results.length} ${results.length === 1 ? "producto" : "productos"}`}
        headline={collection.headline}
        subtitle={collection.subtitle}
        bg={collection.bg}
        minPrice={minPrice}
        showcase={showcase}
        houses={houseList}
        primary={{ href: "#catalogo", label: "Comprar ahora" }}
        whatsappMessage={`Hola Vitalquimia, quiero asesoría para elegir ${collection.title.toLowerCase()}.`}
        listName={collection.title}
      />

      {/* Pestañas rápidas */}
      <nav aria-label="Colecciones" className="mx-auto mt-10 max-w-[1140px] px-4 sm:px-6">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {tabs.map((t) => {
            const active = filters.g === t.g && filters.c === t.c;
            return (
              <button
                key={t.label}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(t.g, t.c)}
                className={`h-9 shrink-0 rounded-md border px-4 text-[13px] font-semibold transition ${
                  active ? "border-ink bg-ink text-shell" : "border-ink/15 bg-white text-ink hover:border-ink/60"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      {highlights.length >= 4 ? (
        <ParallaxCarousel
          products={highlights}
          title={`Destacados · ${collection.title}`}
          note="Desliza para ver más"
          listName={`${collection.title} · destacados`}
        />
      ) : null}

      <div id="catalogo" className="mx-auto mt-10 grid max-w-[1140px] scroll-mt-32 gap-8 px-4 sm:px-6 lg:grid-cols-[220px_1fr]">
        {/* Filtros: escritorio */}
        <aside className="hidden lg:block" aria-label="Filtros">
          <div className="sticky top-32 max-h-[calc(100vh-9rem)] overflow-y-auto pb-8 pr-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="t-section">Filtrar</h2>
              {filtersCount ? (
                <button type="button" onClick={clearAll} className="text-xs text-stone underline underline-offset-2 hover:text-bronze-deep">
                  Limpiar todo
                </button>
              ) : null}
            </div>
            <FilterPanel products={products} filters={filters} set={set} />
          </div>
        </aside>

        <div className="min-w-0">
          <div className="mb-4 flex items-baseline gap-3">
            <h2 className="t-section">{collection.title}</h2>
            <span className="t-note">
              ({results.length} {results.length === 1 ? "esencia disponible" : "esencias disponibles"})
            </span>
          </div>
          {/* Barra de herramientas */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-0 flex-1 basis-full sm:basis-auto">
              <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M20 20l-4-4" />
              </svg>
              <label className="sr-only" htmlFor="shop-search">Buscar</label>
              <input
                id="shop-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar: Khamrah, Yara, Club de Nuit…"
                className="h-10 w-full rounded-md border border-ink/25 bg-white pl-10 pr-4 text-sm placeholder:text-stone/70 focus:border-ink focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="flex h-10 items-center gap-2 rounded-md border border-ink/20 bg-white px-3.5 text-sm font-semibold text-ink lg:hidden"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
                <circle cx="16" cy="7" r="2" />
                <circle cx="10" cy="17" r="2" />
              </svg>
              Filtros
              {filtersCount ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-terracotta px-1 text-[11px] font-bold text-white">{filtersCount}</span> : null}
            </button>
            <label className="sr-only" htmlFor="shop-sort">Ordenar</label>
            <select
              id="shop-sort"
              value={filters.o}
              onChange={(e) => set("o", e.target.value === "relevancia" ? "" : e.target.value)}
              className="h-10 flex-1 rounded-md border border-ink/20 bg-white px-3 text-sm font-semibold text-ink focus:border-ink focus:outline-none sm:flex-none"
            >
              {sorts.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <p className="mr-2 text-sm text-stone" aria-live="polite">
              <span className="font-medium text-ink">{results.length}</span> {results.length === 1 ? "producto" : "productos"}
            </p>
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => {
                  if (chip.key === "q") setQuery("");
                  set(chip.key, "");
                }}
                className="flex h-7 items-center gap-1.5 rounded-md bg-peach pl-2.5 pr-2 text-xs font-semibold text-ink hover:bg-blush"
                aria-label={`Quitar filtro ${chip.label}`}
              >
                {chip.label}
                <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
              </button>
            ))}
            {chips.length > 1 ? (
              <button type="button" onClick={clearAll} className="text-xs text-stone underline underline-offset-2 hover:text-bronze-deep">
                Limpiar todo
              </button>
            ) : null}
          </div>

          {results.length ? (
            <>
              <ul className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3">
                {visible.map((p, i) => (
                  <GridSlot key={p.slug} showAdvice={i > 0 && i % adviceTileEvery === 0} collectionTitle={collection.title}>
                    <li>
                      <ProductCard product={p} position={i} listName={collection.title} morph={!inCarousel.has(p.slug)} />
                    </li>
                  </GridSlot>
                ))}
              </ul>

              <div className="mt-12 flex flex-col items-center gap-3">
                <p className="text-xs text-stone">
                  Mostrando {visible.length} de {results.length}
                </p>
                <div className="h-1 w-48 overflow-hidden rounded-full bg-peach">
                  <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${(visible.length / results.length) * 100}%` }} />
                </div>
                {visible.length < results.length ? (
                  <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="cta-primary mt-2">
                    Ver más productos
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <div className="mt-6 rounded-2xl border border-ink/10 bg-white/60 px-6 py-14 text-center">
              <p className="t-name text-lg">No encontramos esa esencia</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-stone">
                Prueba con menos filtros o escríbenos: si no está en el catálogo, te decimos si podemos conseguirla.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button type="button" onClick={clearAll} className="cta-secondary border border-ink/15">
                  Limpiar filtros
                </button>
                <a
                  href={whatsappLink(`Hola Vitalquimia, busco ${filters.q || "un perfume"} y no lo encontré en la tienda.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track("generate_lead", { method: "whatsapp", search_term: filters.q })}
                  className="cta-primary"
                >
                  Preguntar por WhatsApp
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Filtros: hoja inferior en móvil */}
      <div className={`fixed inset-0 z-50 lg:hidden ${sheetOpen ? "" : "pointer-events-none"}`} aria-hidden={!sheetOpen}>
        <div
          onClick={() => setSheetOpen(false)}
          className={`absolute inset-0 bg-ink/40 transition-opacity ${sheetOpen ? "opacity-100" : "opacity-0"}`}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filtros"
          className={`absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col rounded-t-2xl bg-shell transition-transform duration-300 ${
            sheetOpen ? "translate-y-0" : "translate-y-full"
          }`}
        >
          <div className="flex items-center justify-between border-b border-sand px-5 py-4">
            <h2 className="t-section">Filtrar</h2>
            <button type="button" onClick={() => setSheetOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-md text-ink hover:bg-peach" aria-label="Cerrar filtros">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 pt-5">
            <FilterPanel products={products} filters={filters} set={set} />
          </div>
          <div className="flex gap-3 border-t border-sand px-5 py-4">
            <button type="button" onClick={clearAll} className="h-11 flex-1 rounded-md border border-ink/20 text-sm font-semibold text-ink">
              Limpiar
            </button>
            <button type="button" onClick={() => setSheetOpen(false)} className="h-11 flex-[2] rounded-md bg-ink text-sm font-semibold text-shell">
              Ver {results.length} productos
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Inserta la tarjeta de asesoría dentro de la grilla cada `adviceTileEvery` productos. */
function GridSlot({ showAdvice, collectionTitle, children }: { showAdvice: boolean; collectionTitle: string; children: React.ReactNode }) {
  return (
    <>
      {showAdvice ? (
        <li className="col-span-2 md:col-span-1">
          <a
            href={whatsappLink("Hola Vitalquimia, quiero asesoría para elegir un perfume.")}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("generate_lead", { method: "whatsapp", item_list_name: collectionTitle })}
            className="group flex h-full min-h-56 flex-col justify-between rounded-xl bg-vanilla p-6 text-ink ring-1 ring-ink/10"
          >
            <span className="t-kicker">Asesoría gratis</span>
            <span>
              <span className="t-display block text-2xl">¿No sabes cuál elegir?</span>
              <span className="mt-2 block text-sm text-stone">
                Cuéntanos qué perfumes te gustan o para quién es el regalo y te recomendamos por WhatsApp.
              </span>
            </span>
            <span className="mt-4 inline-flex w-fit items-center gap-2 rounded-md bg-ink px-4 py-2.5 text-xs font-semibold text-shell transition group-hover:bg-[#52463f]">
              Escribir ahora →
            </span>
          </a>
        </li>
      ) : null}
      {children}
    </>
  );
}

