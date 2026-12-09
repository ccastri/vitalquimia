"use client";

import Link from "next/link";
import { ProductImage } from "@/components/ProductImage";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { track } from "@/lib/analytics";
import { trustPoints } from "@/lib/marketing";
import type { Product } from "@/lib/products";
import { formatPrice, whatsappLink } from "@/lib/site";

/**
 * Portada de campaña (inicio y tienda): bloque pastel cálido, titular en mayúsculas con contorno,
 * precio "desde", dos acciones (comprar / asesoría) y frascos reales flotando en un círculo.
 * Debajo, las casas como accesos directos y la barra de beneficios.
 */
export function CampaignHero({
  eyebrow,
  headline,
  subtitle,
  bg,
  minPrice,
  showcase,
  houses,
  primary,
  whatsappMessage,
  listName,
  as: Heading = "h1",
}: {
  eyebrow: string;
  headline: [string, string];
  subtitle: string;
  bg: string;
  minPrice?: number;
  showcase: Product[];
  houses: string[];
  primary: { href: string; label: string };
  whatsappMessage: string;
  listName: string;
  as?: "h1" | "h2";
}) {
  const [left, center, right] = [showcase[1], showcase[0], showcase[2]];

  return (
    <section className="mx-auto max-w-[1140px] px-4 pt-4 sm:px-6 sm:pt-7">
      <div
        className="relative overflow-hidden rounded-2xl px-6 pb-8 pt-8 shadow-[0_6px_24px_rgba(58,50,45,0.04)] sm:rounded-3xl sm:px-12 sm:pb-10 sm:pt-10"
        style={{ background: bg }}
      >
        <div className="grid items-center gap-8 md:grid-cols-12">
          <div className="space-y-4 md:col-span-6">
            <span className="t-kicker inline-block rounded-full bg-white/60 px-3 py-1">
              {eyebrow}
            </span>
            <Heading className="t-display text-[2.5rem] sm:text-5xl lg:text-[3.6rem]">
              {headline[0]}
              <br />
              {headline[1]}
            </Heading>
            <p className="max-w-md text-sm leading-relaxed text-stone sm:text-base">{subtitle}</p>

            {minPrice ? (
              <p className="flex items-baseline gap-2 text-ink">
                <span className="t-note">Desde</span>
                <span className="t-name text-2xl tabular-nums sm:text-3xl">{formatPrice(minPrice)}</span>
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href={primary.href} className="cta-primary">
                {primary.label}
              </Link>
              <a
                href={whatsappLink(whatsappMessage)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("generate_lead", { method: "whatsapp", item_list_name: listName })}
                className="cta-secondary"
              >
                <WhatsAppIcon className="h-4 w-4 text-[#1f7a4d]" />
                Asesoría gratis
              </a>
            </div>
          </div>

          {center ? (
            <div className="relative flex justify-center md:col-span-6 md:justify-end">
              <div className="relative flex h-[270px] w-[270px] items-center justify-center rounded-full bg-white/45 shadow-[inset_0_2px_14px_rgba(58,50,45,0.06)] sm:h-[330px] sm:w-[330px]">
                <span className="pointer-events-none absolute inset-3 rounded-full border border-white/80" aria-hidden="true" />
                <span className="absolute bottom-9 left-1/2 h-4 w-40 -translate-x-1/2 rounded-[50%] bg-[#3a322d]/10 blur-sm" aria-hidden="true" />
                {left ? <HeroBottle product={left} className="absolute bottom-10 left-3 h-[42%] w-[30%] sm:left-5" delay="-2s" /> : null}
                <HeroBottle product={center} className="relative z-10 mb-4 h-[64%] w-[44%]" />
                {right ? <HeroBottle product={right} className="absolute bottom-10 right-3 h-[42%] w-[30%] sm:right-5" delay="-3.5s" /> : null}
              </div>
            </div>
          ) : null}
        </div>

        {houses.length ? (
          <nav aria-label="Casas" className="mt-8 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-5">
            <span className="t-kicker mr-1">Casas</span>
            {houses.map((h) => (
              <Link
                key={h}
                href={`/tienda?h=${encodeURIComponent(h)}`}
                className="rounded-md bg-white/60 px-2.5 py-1 text-xs font-semibold text-ink transition hover:bg-white"
              >
                {h}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>

      <TrustBar />
    </section>
  );
}

function HeroBottle({ product, className, delay }: { product: Product; className: string; delay?: string }) {
  return (
    <Link
      href={`/producto/${product.slug}`}
      aria-label={`${product.name} de ${product.house}`}
      className={`animate-float block mix-blend-multiply ${className}`}
      style={delay ? { animationDelay: delay } : undefined}
    >
      <ProductImage product={product} sizes="(min-width: 640px) 160px, 120px" priority className="h-full w-full" />
    </Link>
  );
}

export function TrustBar() {
  return (
    <ul className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {trustPoints.map((t) => (
        <li key={t.title} className="flex items-center gap-3 rounded-xl border border-ink/[0.06] bg-white px-4 py-3.5">
          <TrustIcon name={t.icon} />
          <span className="min-w-0">
            <span className="t-name block text-[13px]">{t.title}</span>
            <span className="block text-xs leading-snug text-stone">{t.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function TrustIcon({ name }: { name: (typeof trustPoints)[number]["icon"] }) {
  const paths: Record<typeof name, React.ReactNode> = {
    truck: (
      <>
        <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
        <circle cx="7" cy="17.5" r="1.6" />
        <circle cx="17" cy="17.5" r="1.6" />
      </>
    ),
    chat: <path d="M4 5h16v11H9l-5 4V5z" />,
    gift: (
      <>
        <path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13" />
        <path d="M12 7c-2-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3-2-5 1z" />
      </>
    ),
    check: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M8 12.5l2.7 2.7L16 9.8" />
      </>
    ),
  };
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-peach text-terracotta">
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
        {paths[name]}
      </svg>
    </span>
  );
}
