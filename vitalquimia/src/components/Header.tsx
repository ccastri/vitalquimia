"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { EssenceDrop, Lockup, Monogram } from "@/components/brand";
import { useCatalog } from "@/components/CatalogProvider";
import { ProductImage } from "@/components/ProductImage";
import { SearchOverlay } from "@/components/SearchOverlay";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { useCart } from "@/components/cart/CartProvider";
import { track } from "@/lib/analytics";
import { announcements, collections, priceRanges } from "@/lib/marketing";
import { fromPrice, genders, housesOf, type Product } from "@/lib/products";
import { formatPrice, whatsappLink } from "@/lib/site";
import { toneOf } from "@/lib/tones";

type Group = { href: string; label: string; bg: string; list: Product[] };

const withPhoto = (list: Product[]) => list.filter((p) => p.variants.some((v) => v.image));

/**
 * Encabezado: anuncios rotativos, barra que se vuelve cápsula flotante al bajar, menú grande de la
 * tienda con productos reales, buscador instantáneo (⌘K o /) y bolsa con contador que salta.
 */
export function Header() {
  const products = useCatalog();
  const { count, open } = useCart();
  const pathname = usePathname();
  const [msg, setMsg] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [mega, setMega] = useState(false);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [bump, setBump] = useState(false);
  const lastCount = useRef(count);
  const megaTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const groups: Group[] = useMemo(
    () =>
      [
        ...genders.map((g) => ({
          href: `/tienda?g=${g.name}`,
          label: g.label,
          bg: collections[g.name].bg,
          list: products.filter((p) => p.gender === g.name && p.category === "Perfume"),
        })),
        { href: "/tienda?c=Kit", label: "Kits de regalo", bg: collections.Kit.bg, list: products.filter((p) => p.category === "Kit") },
      ].filter((c) => c.list.length),
    [products],
  );
  const houses = useMemo(() => housesOf(products).filter((h) => h !== "Línea árabe"), [products]);
  const latest = useMemo(() => withPhoto(products.filter((p) => p.isNew))[0] ?? withPhoto(products)[0], [products]);

  // Anuncios rotativos
  useEffect(() => {
    if (announcements.length < 2) return;
    const t = setInterval(() => setMsg((i) => (i + 1) % announcements.length), 4500);
    return () => clearInterval(t);
  }, []);

  // Cápsula flotante al bajar
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Atajos: ⌘K / Ctrl+K o "/" abren el buscador
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /input|textarea|select/i.test(e.target.tagName);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setSearch(true);
      }
      if (e.key === "Escape") {
        setMega(false);
        setMenu(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // La bolsa salta cuando sube el contador
  useEffect(() => {
    const up = count > lastCount.current;
    lastCount.current = count;
    if (!up) return;
    setBump(true);
    const t = setTimeout(() => setBump(false), 950);
    return () => clearTimeout(t);
  }, [count]);

  // Cerrar menús al navegar
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMega(false);
    setMenu(false);
  }

  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menu]);

  const openMega = () => {
    clearTimeout(megaTimer.current);
    setMega(true);
  };
  const closeMega = () => {
    clearTimeout(megaTimer.current);
    megaTimer.current = setTimeout(() => setMega(false), 140);
  };

  const advice = whatsappLink("Hola Vitalquimia, quiero asesoría para elegir un perfume.");
  const lead = () => track("generate_lead", { method: "whatsapp_header" });

  return (
    <>
      <header className="sticky top-0 z-40">
        {/* Anuncios */}
        <div
          className={`overflow-hidden bg-ink text-shell transition-[max-height,opacity] duration-300 ${scrolled ? "max-h-0 opacity-0" : "max-h-10 opacity-100"}`}
        >
          <div className="mx-auto flex h-9 max-w-[1140px] items-center justify-between gap-4 px-4 text-xs sm:px-6">
            <span className="hidden text-shell/55 md:inline">Perfumería árabe · Colombia</span>
            <div className="flex flex-1 items-center justify-center gap-3 md:flex-none">
              <span key={msg} className="animate-[slideUp_0.45s_cubic-bezier(0.22,1,0.36,1)] font-medium" aria-live="polite">
                {announcements[msg]}
              </span>
              {announcements.length > 1 ? (
                <span className="hidden gap-1 sm:flex" aria-hidden="true">
                  {announcements.map((_, i) => (
                    <span key={i} className={`h-1 rounded-full transition-all duration-300 ${i === msg ? "w-4 bg-clay" : "w-1 bg-shell/30"}`} />
                  ))}
                </span>
              ) : null}
            </div>
            <a href={advice} target="_blank" rel="noopener noreferrer" onClick={lead} className="hidden items-center gap-1.5 font-semibold text-shell/85 hover:text-white md:flex">
              <WhatsAppIcon className="h-3.5 w-3.5" /> Escríbenos
            </a>
          </div>
        </div>

        {/* Barra principal: se vuelve cápsula al bajar */}
        <div className={`transition-[padding] duration-300 ${scrolled ? "px-2 pt-2 sm:px-4" : ""}`}>
          <div
            onMouseLeave={closeMega}
            className={`relative mx-auto transition-all duration-300 ${
              scrolled
                ? "max-w-[1140px] rounded-2xl border border-ink/[0.08] bg-white/80 shadow-[0_10px_30px_-12px_rgba(58,50,45,0.28)] backdrop-blur-xl"
                : "max-w-[100vw] border-b border-ink/[0.07] bg-shell/90 backdrop-blur-md"
            }`}
          >
            <div className={`mx-auto flex max-w-[1140px] items-center gap-2 px-3 transition-[height] duration-300 sm:px-6 ${scrolled ? "h-14" : "h-16"}`}>
              <button
                type="button"
                onClick={() => setMenu(true)}
                className="flex h-10 w-10 items-center justify-center rounded-md text-ink hover:bg-peach lg:hidden"
                aria-label="Abrir menú"
                aria-expanded={menu}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M4 7h16M4 12h10M4 17h16" />
                </svg>
              </button>

              <Link href="/" className="logo-link flex items-center gap-2.5" aria-label="Vitalquimia, perfumería árabe. Inicio">
                <Monogram intro className="h-10 w-10 text-ink" />
                <Lockup className="hidden sm:flex" />
              </Link>

              <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Principal">
                <button
                  type="button"
                  onMouseEnter={openMega}
                  onClick={() => setMega((m) => !m)}
                  aria-expanded={mega}
                  aria-controls="menu-tienda"
                  className={`flex h-10 items-center gap-1 rounded-md px-3 text-sm font-semibold text-ink transition ${mega ? "bg-peach" : "hover:bg-peach/60"}`}
                >
                  Tienda
                  <svg viewBox="0 0 12 12" className={`h-3 w-3 transition-transform ${mega ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M3 4.5l3 3 3-3" />
                  </svg>
                </button>
                {genders.map((g) => (
                  <Link key={g.name} href={`/tienda?g=${g.name}`} onMouseEnter={closeMega} className="nav-link px-3 py-2 text-sm font-medium text-ink">
                    {g.label}
                  </Link>
                ))}
                <Link href="/#asesoria" onMouseEnter={closeMega} className="nav-link px-3 py-2 text-sm font-medium text-ink">
                  Asesoría
                </Link>
              </nav>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearch(true)}
                  className="flex h-10 min-w-10 items-center justify-center gap-2 rounded-md border border-ink/15 bg-white px-2.5 text-sm text-stone transition hover:border-ink/50 hover:text-ink"
                  aria-label="Buscar perfume"
                  aria-keyshortcuts="Meta+K"
                >
                  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <circle cx="11" cy="11" r="6.5" />
                    <path d="M20 20l-4-4" />
                  </svg>
                  <span className="hidden pr-6 xl:inline">Buscar perfume</span>
                  <kbd className="hidden rounded border border-ink/15 px-1.5 font-sans text-[10px] font-semibold text-stone xl:inline">⌘K</kbd>
                </button>
                <a
                  href={advice}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={lead}
                  className="hidden h-10 w-10 items-center justify-center rounded-md border border-ink/15 bg-white text-[#1f7a4d] transition hover:border-[#1f7a4d] sm:flex"
                  aria-label="Escríbenos por WhatsApp"
                >
                  <WhatsAppIcon className="h-[18px] w-[18px]" />
                </a>
                <button
                  type="button"
                  onClick={open}
                  className={`relative flex h-10 items-center gap-2 rounded-md bg-ink px-3 text-shell transition hover:bg-[#52463f] ${bump ? "animate-[bump_0.5s_ease_0.38s]" : ""}`}
                  aria-label={`Abrir bolsa, ${count} ${count === 1 ? "artículo" : "artículos"}`}
                >
                  {bump ? <EssenceDrop className="bag-drop pointer-events-none absolute left-[13px] top-0 h-4 w-2.5" /> : null}
                  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M5 8h14l-1.2 12H6.2L5 8z" />
                    <path d="M9 8V6.5a3 3 0 016 0V8" />
                  </svg>
                  <span className="hidden text-sm font-semibold sm:inline">Bolsa</span>
                  <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold tabular-nums ${count ? "bg-terracotta text-white" : "bg-white/15 text-shell/70"}`}>
                    {count}
                  </span>
                </button>
              </div>
            </div>

            {/* Menú grande de la tienda (escritorio) */}
            <div
              id="menu-tienda"
              onMouseEnter={openMega}
              className={`absolute inset-x-0 top-full hidden px-2 pt-2 lg:block ${mega ? "visible" : "invisible"}`}
            >
              <div
                className={`mx-auto max-w-[1140px] rounded-2xl border border-ink/[0.08] bg-shell p-6 shadow-[0_24px_60px_-20px_rgba(58,50,45,0.35)] transition duration-200 ${
                  mega ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
                }`}
              >
                <div className="grid grid-cols-12 gap-6">
                  <div className="col-span-7">
                    <p className="t-kicker mb-3">Colecciones</p>
                    <div className="grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2">
                      {groups.map((c) => (
                        <Link key={c.href} href={c.href} className="group flex items-center gap-3 rounded-xl p-3 transition hover:-translate-y-0.5" style={{ background: c.bg }}>
                          <span className="flex h-16 w-20 shrink-0 items-end justify-center">
                            {withPhoto(c.list)
                              .slice(0, 2)
                              .map((p, i) => (
                                <ProductImage
                                  key={p.slug}
                                  product={p}
                                  sizes="48px"
                                  className={`w-1/2 transition duration-500 group-hover:-translate-y-1 ${i ? "h-[78%]" : "h-full"}`}
                                />
                              ))}
                          </span>
                          <span>
                            <span className="t-name block text-base">{c.label}</span>
                            <span className="t-note">
                              {c.list.length} productos · desde {formatPrice(Math.min(...c.list.map(fromPrice)))}
                            </span>
                          </span>
                        </Link>
                      ))}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <span className="t-kicker mr-1">Presupuesto</span>
                      {priceRanges.map((r) => (
                        <Link key={r.id} href={`/tienda?p=${r.id}`} className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-ink/10 hover:ring-ink/40">
                          {r.label}
                        </Link>
                      ))}
                      <Link href="/tienda" className="ml-auto text-xs font-semibold text-ink underline underline-offset-4 hover:text-ink/70">
                        Ver toda la tienda →
                      </Link>
                    </div>
                  </div>

                  <div className="col-span-2">
                    <p className="t-kicker mb-3">Casas</p>
                    <ul className="space-y-1.5">
                      {houses.map((h) => (
                        <li key={h}>
                          <Link href={`/tienda?h=${encodeURIComponent(h)}`} className="group flex items-center justify-between text-sm font-medium text-ink hover:text-ink/60">
                            {h}
                            <span className="text-[11px] tabular-nums text-stone/70">{products.filter((p) => p.house === h).length}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {latest ? (
                    <Link href={`/producto/${latest.slug}`} className="group col-span-3 flex flex-col overflow-hidden rounded-xl text-ink" style={{ background: toneOf(latest.slug).vivid }}>
                      <span className="t-kicker px-4 pt-4">{latest.isNew ? "Recién llegado" : "Destacado"}</span>
                      <span className="t-name mt-1 px-4 text-[1.35rem]">{latest.name}</span>
                      <span className="t-price mt-1 px-4 text-sm text-ink/75">{formatPrice(fromPrice(latest))}</span>
                      <span className="relative mt-auto flex h-40 items-end justify-center">
                        <span className="h-full w-3/4 mix-blend-multiply transition duration-500 group-hover:-translate-y-1.5 group-hover:-rotate-3">
                          <ProductImage product={latest} sizes="200px" className="h-full w-full" />
                        </span>
                      </span>
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Menú móvil */}
      <div className={`fixed inset-0 z-[60] lg:hidden ${menu ? "" : "pointer-events-none"}`} aria-hidden={!menu} inert={!menu}>
        <div className={`absolute inset-0 bg-ink/40 transition-opacity duration-300 ${menu ? "opacity-100" : "opacity-0"}`} onClick={() => setMenu(false)} />
        <nav
          aria-label="Menú"
          className={`absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col bg-shell shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${menu ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="flex h-16 items-center justify-between border-b border-ink/10 px-4">
            <Link href="/" onClick={() => setMenu(false)} className="flex items-center gap-2.5">
              <Monogram className="h-9 w-9 text-ink" />
              <Lockup />
            </Link>
            <button type="button" onClick={() => setMenu(false)} className="flex h-10 w-10 items-center justify-center rounded-md text-ink hover:bg-peach" aria-label="Cerrar menú">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-5">
            <button
              type="button"
              onClick={() => {
                setMenu(false);
                setSearch(true);
              }}
              className="flex h-12 w-full items-center gap-3 rounded-lg border border-ink/15 bg-white px-4 text-sm text-stone"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M20 20l-4-4" />
              </svg>
              Buscar perfume o casa
            </button>
            <div className="mt-5 grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2">
              {groups.map((c, i) => (
                <Link
                  key={c.href}
                  href={c.href}
                  onClick={() => setMenu(false)}
                  className={`flex flex-col rounded-xl p-3 transition-all duration-500 ${menu ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"}`}
                  style={{ background: c.bg, transitionDelay: menu ? `${120 + i * 60}ms` : "0ms" }}
                >
                  <span className="flex h-20 items-end justify-center">
                    {withPhoto(c.list)
                      .slice(0, 2)
                      .map((p, j) => (
                        <ProductImage key={p.slug} product={p} sizes="60px" className={`w-1/2 ${j ? "h-[78%]" : "h-full"}`} />
                      ))}
                  </span>
                  <span className="t-name mt-2 text-base">{c.label}</span>
                  <span className="t-note">{c.list.length} productos</span>
                </Link>
              ))}
            </div>
            <p className="t-kicker mb-2 mt-6">Casas</p>
            <div className="flex flex-wrap gap-1.5">
              {houses.map((h) => (
                <Link key={h} href={`/tienda?h=${encodeURIComponent(h)}`} onClick={() => setMenu(false)} className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-ink/10">
                  {h}
                </Link>
              ))}
            </div>
            <ul className="mt-6 divide-y divide-ink/10 border-y border-ink/10">
              {[
                ["/tienda", "Toda la tienda"],
                ["/#asesoria", "Asesoría gratis"],
                ["/carrito", `Tu bolsa (${count})`],
              ].map(([href, label]) => (
                <li key={href}>
                  <Link href={href} onClick={() => setMenu(false)} className="flex items-center justify-between py-3.5 text-sm font-semibold text-ink">
                    {label} <span aria-hidden="true">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="border-t border-ink/10 p-4">
            <a href={advice} target="_blank" rel="noopener noreferrer" onClick={lead} className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#1f7a4d] text-sm font-semibold text-white">
              <WhatsAppIcon className="h-5 w-5" /> Asesoría por WhatsApp
            </a>
          </div>
        </nav>
      </div>

      <SearchOverlay open={search} onClose={() => setSearch(false)} />
    </>
  );
}
