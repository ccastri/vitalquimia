"use client";

import { priceRanges } from "@/lib/marketing";
import { genders, housesOf, type Product } from "@/lib/products";
import { facetCount, type FilterKey, type Filters } from "./filters";

type Option = { value: string; label: string };

/** Panel de filtros con conteos: barra lateral en escritorio y hoja inferior en móvil. */
export function FilterPanel({
  products,
  filters,
  set,
}: {
  products: Product[];
  filters: Filters;
  set: (key: FilterKey, value: string) => void;
}) {
  const presentations = Array.from(
    new Set(products.flatMap((p) => p.variants.map((v) => v.presentation)).filter((x): x is string => Boolean(x))),
  );

  const groups: { key: FilterKey; title: string; options: Option[] }[] = [
    { key: "g", title: "Para", options: genders.map((g) => ({ value: g.name, label: g.label })) },
    {
      key: "c",
      title: "Tipo",
      options: [
        { value: "Perfume", label: "Perfumes" },
        { value: "Kit", label: "Kits y sets" },
      ],
    },
    { key: "p", title: "Precio", options: priceRanges.map((r) => ({ value: r.id, label: r.label })) },
    {
      key: "pr",
      title: "Presentación",
      options: presentations.map((p) => ({ value: p, label: p === "Cofre" ? "Cofre de regalo" : p })),
    },
    { key: "h", title: "Casa", options: housesOf(products).map((h) => ({ value: h, label: h })) },
  ];

  return (
    <div className="divide-y divide-ink/10">
      <label className="flex cursor-pointer items-center justify-between gap-3 pb-5">
        <span className="text-sm text-ink">Solo nuevos lanzamientos</span>
        <input
          type="checkbox"
          checked={filters.n === "1"}
          onChange={(e) => set("n", e.target.checked ? "1" : "")}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative h-6 w-11 shrink-0 rounded-full bg-sand transition peer-checked:bg-ink peer-focus-visible:ring-2 peer-focus-visible:ring-bronze after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
        />
      </label>

      {groups.map((group) => (
        <fieldset key={group.key} className="py-5">
          <legend className="t-kicker mb-3 flex w-full items-center justify-between">
            {group.title}
            {filters[group.key] ? (
              <button
                type="button"
                onClick={() => set(group.key, "")}
                className="text-[11px] font-semibold normal-case tracking-normal text-stone underline underline-offset-2 hover:text-ink"
              >
                Quitar
              </button>
            ) : null}
          </legend>
          <ul className={`space-y-1 ${group.key === "h" ? "max-h-72 overflow-y-auto pr-1" : ""}`}>
            {group.options.map((opt) => {
              const checked = filters[group.key] === opt.value;
              const count = facetCount(products, filters, group.key, opt.value);
              const disabled = !checked && count === 0;
              return (
                <li key={opt.value}>
                  <label
                    className={`flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-bronze ${
                      checked ? "bg-peach font-semibold text-ink" : disabled ? "cursor-not-allowed text-stone/40" : "text-stone hover:bg-peach/60 hover:text-ink"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => set(group.key, checked ? "" : opt.value)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${
                        checked ? "border-ink bg-ink text-shell" : "border-ink/30 bg-white"
                      }`}
                    >
                      {checked ? (
                        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M3.5 8.5l3 3 6-7" />
                        </svg>
                      ) : null}
                    </span>
                    <span className="flex-1">{opt.label}</span>
                    <span className="text-xs tabular-nums text-stone/70">{count}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}
