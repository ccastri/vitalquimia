"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useCatalog } from "@/components/CatalogProvider";
import { ProductCard } from "@/components/ProductCard";
import { fromPrice, genders, housesOf } from "@/lib/products";

type Sort = "relevancia" | "precio-asc" | "precio-desc" | "nombre";

export function ShopClient() {
  const products = useCatalog();
  const houses = useMemo(() => housesOf(products), [products]);
  const params = useSearchParams();
  const router = useRouter();
  const gender = params.get("g") ?? "";
  const house = params.get("h") ?? "";
  const category = params.get("c") ?? "";
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("relevancia");

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`/tienda${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter(
      (p) =>
        (!gender || p.gender === gender) &&
        (!house || p.house === house) &&
        (!category || p.category === category) &&
        (!q || `${p.name} ${p.house}`.toLowerCase().includes(q)),
    );
    if (sort === "precio-asc") list.sort((a, b) => fromPrice(a) - fromPrice(b));
    if (sort === "precio-desc") list.sort((a, b) => fromPrice(b) - fromPrice(a));
    if (sort === "nombre") list.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "relevancia") list.sort((a, b) => Number(b.isNew) - Number(a.isNew));
    return list;
  }, [products, gender, house, category, query, sort]);

  const selectClass =
    "h-11 rounded-full border border-[#dcc9af] bg-[#fffdf9] px-4 text-sm text-ink shadow-sm focus:border-bronze focus:outline-none";

  return (
    <>
      <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoría">
        {[
          { value: "", label: "Todo" },
          ...genders.map((g) => ({ value: g.name, label: g.label })),
        ].map((opt) => {
          const active = !category && gender === opt.value;
          return (
            <button
              key={opt.label}
              type="button"
              aria-pressed={active}
              onClick={() => {
                const next = new URLSearchParams(params.toString());
                next.delete("c");
                if (opt.value) next.set("g", opt.value);
                else next.delete("g");
                router.replace(`/tienda${next.size ? `?${next}` : ""}`, { scroll: false });
              }}
              className={`h-11 rounded-full border px-5 text-xs uppercase tracking-[0.2em] transition ${
                active ? "border-oak bg-oak text-cream shadow-[0_8px_20px_rgba(107,74,46,0.14)]" : "border-[#dcc9af] bg-[#fffdf9] text-stone hover:border-oak hover:text-oak"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={category === "Kit"}
          onClick={() => setParam("c", category === "Kit" ? "" : "Kit")}
          className={`h-11 rounded-full border px-5 text-xs uppercase tracking-[0.2em] transition ${
            category === "Kit" ? "border-olive bg-olive text-cream shadow-[0_8px_20px_rgba(139,134,76,0.2)]" : "border-[#dcc9af] bg-[#fffdf9] text-stone hover:border-olive hover:text-olive-deep"
          }`}
        >
          Kits
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-b border-sand pb-6">
        <label className="sr-only" htmlFor="shop-search">Buscar</label>
        <input
          id="shop-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar fragancia o casa"
          className="h-11 min-w-0 flex-1 rounded-full border border-sand bg-cream px-5 text-sm placeholder:text-stone/70 focus:border-bronze focus:outline-none sm:max-w-xs"
        />
        <label className="sr-only" htmlFor="shop-house">Casa</label>
        <select id="shop-house" value={house} onChange={(e) => setParam("h", e.target.value)} className={selectClass}>
          <option value="">Todas las casas</option>
          {houses.map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="shop-sort">Ordenar</label>
        <select id="shop-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={selectClass}>
          <option value="relevancia">Novedades primero</option>
          <option value="precio-asc">Precio: menor a mayor</option>
          <option value="precio-desc">Precio: mayor a menor</option>
          <option value="nombre">Nombre A–Z</option>
        </select>
        <span className="ml-auto text-sm text-stone" aria-live="polite">
          {results.length} {results.length === 1 ? "producto" : "productos"}
        </span>
      </div>

      {results.length ? (
        <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4">
          {results.map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      ) : (
        <div className="py-24 text-center">
          <p className="font-serif text-2xl italic text-oak">No encontramos esa esencia</p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              router.replace("/tienda", { scroll: false });
            }}
            className="mt-4 text-sm text-stone underline underline-offset-4 hover:text-bronze-deep"
          >
            Limpiar filtros
          </button>
        </div>
      )}
    </>
  );
}
