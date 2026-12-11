import Link from "next/link";
import { CampaignHero } from "@/components/CampaignHero";
import { ParallaxCarousel } from "@/components/ParallaxCarousel";
import { ProductCard } from "@/components/ProductCard";
import { ProductImage } from "@/components/ProductImage";
import { getCatalog } from "@/lib/catalog";
import { collections, featured, priceRanges } from "@/lib/marketing";
import { fromPrice, genders, housesOf, type Product } from "@/lib/products";
import { formatPrice, site, whatsappLink } from "@/lib/site";

// Portada orientada a la compra: cada bloque termina en una acción (ver colección, filtrar
// por presupuesto, añadir a la bolsa o pedir asesoría). Sin elementos solo decorativos.
export default async function Home() {
  const products = await getCatalog();
  const houses = housesOf(products).filter((h) => h !== "Línea árabe");
  const withPhoto = (list: Product[]) => list.filter((p) => p.variants.some((v) => v.image));
  const perfumes = products.filter((p) => p.category === "Perfume");
  const kits = products.filter((p) => p.category === "Kit");

  const picks = [
    ...products.filter((p) => featured.includes(p.slug)),
    ...products.filter((p) => p.isNew && !featured.includes(p.slug)),
  ];
  const spotlight = withPhoto(picks.length >= 5 ? picks : [...picks, ...withPhoto(perfumes).filter((p) => !picks.includes(p))]).slice(0, 10);
  // El carrusel lleva la transición tarjeta → ficha; las tarjetas repetidas más abajo no.
  const inCarousel = new Set(spotlight.map((p) => p.slug));
  const khamrah = products.filter((p) => p.name.startsWith("Khamrah"));
  const todo = collections.todo;

  const categories = [
    ...genders.map((g) => ({
      href: `/tienda?g=${g.name}`,
      label: g.label,
      mood: g.mood,
      list: products.filter((p) => p.gender === g.name && p.category === "Perfume"),
      bg: collections[g.name].bg,
    })),
    ...(kits.length
      ? [{ href: "/tienda?c=Kit", label: "Kits de regalo", mood: "Sets listos para entregar", list: kits, bg: collections.Kit.bg }]
      : []),
  ].filter((c) => c.list.length);

  return (
    <div className="pb-6">
      <CampaignHero
        as="h1"
        eyebrow={`Perfumería · ${products.length} productos`}
        headline={todo.headline}
        subtitle="Perfumes importados de las casas más buscadas —Lattafa, Armaf, Afnan, Al Haramain y más—, elegidos uno a uno. Te asesoramos por WhatsApp para encontrar el tuyo."
        bg={todo.bg}
        minPrice={products.length ? Math.min(...products.map(fromPrice)) : undefined}
        showcase={spotlight.slice(0, 3)}
        houses={houses}
        primary={{ href: "/tienda", label: "Explorar perfumes" }}
        whatsappMessage="Hola Vitalquimia, quiero asesoría para elegir un perfume."
        listName="Inicio"
      />

      {/* Compra por categoría */}
      <section className="reveal mx-auto max-w-[1140px] px-4 pt-14 sm:px-6">
        <SectionHeading title="¿Para quién es?" note="Elige una colección" />
        <div
          className={`mt-6 grid grid-cols-2 gap-3 sm:gap-5 max-lg:[&>*:last-child:nth-child(odd)]:col-span-2 ${
            categories.length > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3"
          }`}
        >
          {categories.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="product-card group flex flex-col rounded-xl border border-ink/[0.06] bg-white p-3 shadow-[0_6px_20px_rgba(58,50,45,0.05)] sm:p-4"
            >
              <div className="flex h-36 items-end justify-center gap-1 rounded-lg px-3 pt-5 sm:h-44" style={{ background: c.bg }}>
                {withPhoto(c.list)
                  .slice(0, 3)
                  .map((p, i) => (
                    <ProductImage
                      key={p.slug}
                      product={p}
                      sizes="120px"
                      className={`bottle w-1/3 ${i === 1 ? "h-[92%]" : "h-[72%]"}`}
                    />
                  ))}
              </div>
              <div className="flex flex-1 items-end justify-between gap-3 px-1 pt-3.5">
                <span>
                  <span className="t-name block text-base sm:text-lg">{c.label}</span>
                  <span className="mt-0.5 hidden text-xs text-stone sm:block">{c.mood}</span>
                  <span className="t-price mt-1 block text-xs text-ink/70">
                    {c.list.length} productos · desde {formatPrice(Math.min(...c.list.map(fromPrice)))}
                  </span>
                </span>
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-ink text-shell transition group-hover:bg-[#52463f]"
                  aria-hidden="true"
                >
                  →
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Destacados: carrusel en paralaje */}
      <ParallaxCarousel
        products={spotlight}
        title={picks.length ? "Nuevos lanzamientos" : "Para empezar"}
        note="Desliza para ver más"
        listName="Inicio · destacados"
      />

      {/* Compra por presupuesto */}
      <section className="reveal mx-auto max-w-[1140px] px-4 pt-16 sm:px-6">
        <div className="rounded-2xl border border-ink/10 bg-vanilla p-6 sm:rounded-3xl sm:p-10">
          <div className="flex flex-col justify-between gap-3 border-b border-ink/10 pb-6 md:flex-row md:items-end">
            <div>
              <span className="t-kicker">Compra por presupuesto</span>
              <h2 className="t-display mt-1.5 text-2xl sm:text-3xl">Tu perfume a tu medida</h2>
            </div>
            <p className="max-w-xs text-xs text-stone sm:text-sm">
              Lleva varios: el envío es <strong className="text-ink">gratis desde {formatPrice(site.freeShippingFrom)}</strong>.
            </p>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {priceRanges.map((r) => {
              const count = products.filter((p) => p.variants.some((v) => v.price >= r.min && v.price < r.max)).length;
              if (!count) return null;
              return (
                <Link
                  key={r.id}
                  href={`/tienda?p=${r.id}`}
                  className="group flex items-center justify-between rounded-xl border border-ink/10 bg-white px-5 py-4 transition hover:border-ink"
                >
                  <span>
                    <span className="t-name block text-base">{r.label}</span>
                    <span className="text-xs text-stone">{count} productos</span>
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-peach text-ink transition group-hover:bg-ink group-hover:text-shell" aria-hidden="true">
                    →
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Colección destacada: Khamrah */}
      {khamrah.length > 0 ? (
        <section className="reveal mx-auto max-w-[1140px] px-4 pt-16 sm:px-6">
          <div className="grid gap-8 rounded-2xl bg-rose-sand p-6 sm:rounded-3xl sm:p-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <span className="t-kicker inline-block rounded-full bg-white/60 px-3 py-1">
                Colección destacada · Lattafa
              </span>
              <h2 className="t-display mt-4 text-[2.5rem] sm:text-5xl">Khamrah</h2>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-stone">
                Una familia de fragancias cálidas y especiadas, con versiones en caja y en cofre para regalar.
              </p>
              <Link href="/tienda?q=khamrah" className="cta-primary mt-6">
                Ver la colección
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:col-span-8">
              {khamrah.slice(0, 4).map((p, i) => (
                <li key={p.slug}>
                  <ProductCard product={p} position={i} listName="Khamrah" morph={!inCarousel.has(p.slug)} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* Kits */}
      {kits.length ? (
        <section className="reveal mx-auto max-w-[1140px] px-4 pt-16 sm:px-6">
          <SectionHeading title="Kits y sets de regalo" note={`(${kits.length} sets)`} href="/tienda?c=Kit" />
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
            {kits.slice(0, 3).map((p, i) => (
              <li key={p.slug}>
                <ProductCard product={p} position={i} listName="Inicio · kits" morph={!inCarousel.has(p.slug)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Asesoría: tres pasos */}
      <section id="asesoria" className="reveal mx-auto max-w-[1140px] scroll-mt-28 px-4 pt-16 sm:px-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <span className="t-kicker">Asesoría gratis por WhatsApp</span>
            <h2 className="t-display mt-1.5 text-2xl sm:text-3xl">¿No sabes cuál elegir?</h2>
          </div>
          <a
            href={whatsappLink("Hola Vitalquimia, quiero asesoría para elegir un perfume.")}
            target="_blank"
            rel="noopener noreferrer"
            className="cta-primary self-start md:self-auto"
          >
            Escribir por WhatsApp
          </a>
        </div>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            ["Cuéntanos tu gusto", "Dulce, fresco, amaderado… o el perfume que ya te encanta y para qué ocasión lo quieres."],
            ["Te recomendamos", "Opciones del catálogo según tu gusto y tu presupuesto, con caja o cofre de regalo."],
            ["Confirmas y enviamos", "Te confirmamos disponibilidad, envío y forma de pago por el mismo chat."],
          ].map(([t, d], i) => (
            <li key={t} className="rounded-xl border border-ink/10 bg-white p-6">
              <span className="t-kicker">0{i + 1}</span>
              <h3 className="t-name mt-1.5 text-base">{t}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-stone">{d}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function SectionHeading({ title, note, href }: { title: string; note?: string; href?: string }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="t-section">{title}</h2>
        {note ? <span className="t-note">{note}</span> : null}
      </div>
      {href ? (
        <Link href={href} className="shrink-0 border-b border-ink pb-0.5 text-xs font-semibold text-ink hover:border-terracotta hover:text-terracotta">
          Ver todo
        </Link>
      ) : null}
    </div>
  );
}
