"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { Lockup, Monogram } from "@/components/brand";
import { useCatalog } from "@/components/CatalogProvider";
import { ProductImage } from "@/components/ProductImage";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { track } from "@/lib/analytics";
import { priceRanges, trustPoints } from "@/lib/marketing";
import { genders, housesOf } from "@/lib/products";
import { displayPhone, formatPrice, site, whatsappLink } from "@/lib/site";

/**
 * Pie de página: cierre con llamada a la acción (asesoría por WhatsApp), promesas de compra,
 * mapa de la tienda con casas reales del catálogo y contacto solo con los datos configurados.
 */
export function Footer() {
  const products = useCatalog();
  const pathname = usePathname();
  const houses = useMemo(() => housesOf(products).filter((h) => h !== "Línea árabe"), [products]);
  const hasKits = products.some((p) => p.category === "Kit");
  const trio = useMemo(() => products.filter((p) => p.isNew && p.variants.some((v) => v.image)).slice(0, 3), [products]);
  if (pathname.startsWith("/admin")) return null;

  const advice = whatsappLink("Hola Vitalquimia, quiero asesoría para elegir un perfume.");
  const lead = (method: string) => () => track("generate_lead", { method });
  const contact = [
    { href: advice, label: site.whatsapp ? `WhatsApp ${displayPhone(site.whatsapp)}` : "WhatsApp", ext: true },
    site.email ? { href: `mailto:${site.email}`, label: site.email, ext: false } : null,
    site.instagram ? { href: `https://instagram.com/${site.instagram}`, label: `Instagram @${site.instagram}`, ext: true } : null,
    site.tiktok ? { href: `https://www.tiktok.com/@${site.tiktok}`, label: `TikTok @${site.tiktok}`, ext: true } : null,
    site.facebook ? { href: site.facebook, label: "Facebook", ext: true } : null,
  ].filter((c): c is { href: string; label: string; ext: boolean } => Boolean(c));

  return (
    <footer className="mt-24 text-shell">
      {/* Cierre: llamada a la acción */}
      <div className="relative z-10 mx-auto max-w-[1140px] px-4 sm:px-6">
        <div className="-mb-20 grid items-center gap-6 overflow-hidden rounded-2xl bg-[#F5E6DA] p-6 text-ink shadow-[0_24px_50px_-24px_rgba(58,50,45,0.45)] sm:rounded-3xl sm:p-10 md:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="t-kicker">Asesoría gratis · uno a uno</p>
            <h2 className="t-display mt-3 text-[2.25rem] sm:text-[2.9rem]">
              ¿No sabes cuál elegir?
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-stone">
              Cuéntanos qué aromas te gustan, para quién es y tu presupuesto. Te recomendamos opciones del catálogo y te confirmamos disponibilidad.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href={advice} target="_blank" rel="noopener noreferrer" onClick={lead("whatsapp_footer")} className="cta-primary inline-flex items-center gap-2">
                <WhatsAppIcon className="h-4 w-4" /> Pedir asesoría
              </a>
              <Link href="/tienda" className="cta-secondary">
                Explorar la tienda
              </Link>
            </div>
          </div>
          {trio.length ? (
            <div className="relative hidden h-56 items-end justify-center md:flex" aria-hidden="true">
              <span className="absolute bottom-0 h-48 w-48 rounded-full bg-white/50" />
              {trio.map((p, i) => (
                <span
                  key={p.slug}
                  className={`animate-float relative block mix-blend-multiply ${i === 1 ? "z-10 h-52 w-36" : "h-40 w-28"}`}
                  style={{ animationDelay: `${i * 0.6}s` }}
                >
                  <ProductImage product={p} sizes="150px" className="h-full w-full" />
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="bg-ink pt-28">
        {/* Promesas */}
        <div className="mx-auto max-w-[1140px] px-4 sm:px-6">
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-white/10 md:grid-cols-4">
            {trustPoints.map((t, i) => (
              <li key={t.title} className="bg-ink p-4 sm:p-5">
                <span className="t-kicker text-shell/50">0{i + 1}</span>
                <p className="t-name mt-1 text-[15px] text-shell">{t.title}</p>
                <p className="t-note mt-0.5 text-shell/60">{t.text}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* Mapa de la tienda */}
        <div className="mx-auto grid max-w-[1140px] gap-10 px-4 py-14 sm:px-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <Link href="/" className="logo-link flex items-center gap-3" aria-label="Vitalquimia, perfumería. Inicio">
              <Monogram className="h-12 w-12 text-shell" />
              <Lockup dark />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-shell/65">
              {site.tagline}. Perfumes importados con asesoría uno a uno y envío gratis desde {formatPrice(site.freeShippingFrom)}.
            </p>
            <a
              href={whatsappLink("Hola Vitalquimia, quiero recibir los nuevos lanzamientos.")}
              target="_blank"
              rel="noopener noreferrer"
              onClick={lead("whatsapp_lanzamientos")}
              className="mt-6 inline-flex items-center gap-2 rounded-md border border-white/20 px-4 py-2.5 text-sm font-semibold transition hover:border-white/60"
            >
              <WhatsAppIcon className="h-4 w-4 text-[#5fd08f]" /> Recibir lanzamientos por WhatsApp
            </a>
          </div>

          <nav className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-8" aria-label="Pie de página">
            <div>
              <p className="t-kicker text-shell/50">Tienda</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <FooterLink href="/tienda">Todos los perfumes</FooterLink>
                </li>
                {genders.map((g) => (
                  <li key={g.name}>
                    <FooterLink href={`/tienda?g=${g.name}`}>{g.label}</FooterLink>
                  </li>
                ))}
                {hasKits ? (
                  <li>
                    <FooterLink href="/tienda?c=Kit">Kits de regalo</FooterLink>
                  </li>
                ) : null}
                {priceRanges.map((r) => (
                  <li key={r.id}>
                    <FooterLink href={`/tienda?p=${r.id}`}>{r.label}</FooterLink>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="t-kicker text-shell/50">Casas</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {houses.map((h) => (
                  <li key={h}>
                    <FooterLink href={`/tienda?h=${encodeURIComponent(h)}`}>{h}</FooterLink>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="t-kicker text-shell/50">Ayuda y contacto</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <FooterLink href="/#asesoria">Cómo comprar</FooterLink>
                </li>
                <li>
                  <FooterLink href="/carrito">Tu bolsa</FooterLink>
                </li>
                <li>
                  <FooterLink href="/privacidad">Privacidad y datos</FooterLink>
                </li>
                {contact.map((c) => (
                  <li key={c.href}>
                    <a
                      href={c.href}
                      {...(c.ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      onClick={c.href === advice ? lead("whatsapp_footer") : undefined}
                      className="text-shell/70 transition hover:text-white"
                    >
                      {c.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>

        {/* Marca grande */}
        <div className="overflow-hidden" aria-hidden="true">
          <p className="footer-mark mx-auto max-w-[1140px] select-none whitespace-nowrap px-4 text-center text-[12.5vw] font-extrabold uppercase leading-[0.8] tracking-[0.02em] sm:px-6 lg:text-[10.4rem]">
            VITALQUIMIA
          </p>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-[1140px] flex-col gap-2 px-4 pb-24 pt-5 text-xs text-shell/50 sm:flex-row sm:pb-5 sm:items-center sm:justify-between sm:px-6">
            <p>© 2026 Vitalquimia · Colombia</p>
            <p>Las marcas mencionadas pertenecen a sus respectivos propietarios.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center text-shell/70 transition hover:text-white">
      <span className="h-px w-0 bg-clay transition-all duration-300 group-hover:mr-1.5 group-hover:w-3" aria-hidden="true" />
      {children}
    </Link>
  );
}
