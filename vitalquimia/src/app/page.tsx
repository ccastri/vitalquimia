import Link from "next/link";
import { Monogram } from "@/components/brand";
import { HeroCollage } from "@/components/HeroCollage";
import { ProductCard } from "@/components/ProductCard";
import { getCatalog } from "@/lib/catalog";
import { genders, housesOf } from "@/lib/products";
import { site, whatsappLink } from "@/lib/site";

const swatches = [
  { hex: "#CD7F32", name: "Bronce" },
  { hex: "#FDFBF0", name: "Marfil" },
  { hex: "#E6A163", name: "Albaricoque" },
  { hex: "#8B864C", name: "Oliva" },
  { hex: "#5B5B5B", name: "Piedra" },
];

export default async function Home() {
  const products = await getCatalog();
  const houses = housesOf(products);
  const newArrivals = products.filter((p) => p.isNew && p.category === "Perfume");
  const kits = products.filter((p) => p.category === "Kit").slice(0, 4);
  const khamrah = products.filter((p) => p.name.startsWith("Khamrah"));

  return (
    <>
      {/* Hero */}
      <section className="paper border-b border-sand">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20 lg:px-10">
          <div className="soft-panel relative overflow-hidden rounded-[2rem] px-5 py-7 sm:px-8 lg:px-10 lg:py-10">
            <div className="absolute inset-x-0 top-0 h-40 bg-[radial-gradient(circle_at_top,_rgba(230,161,99,0.25),_transparent_60%)]" aria-hidden="true" />
            <div className="relative grid items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <Monogram className="h-20 w-20 text-oak" />
                <h1 className="mt-6 font-display text-4xl font-semibold leading-[1.05] tracking-[0.06em] text-oak sm:text-5xl lg:text-6xl">
                  VITALQUIMIA
                  <span className="block text-2xl tracking-[0.18em] sm:text-3xl">PERFUME BOUTIQUE</span>
                </h1>
                <p className="eyebrow mt-6 text-stone">{site.tagline}</p>
                <p className="mt-6 max-w-md text-lg font-light leading-relaxed text-stone">
                  Las fragancias más buscadas de la perfumería árabe —Lattafa, Armaf, Afnan, Al Haramain y más— elegidas una a una y con asesoría para encontrar la tuya.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Link href="/tienda" className="cta-primary">
                    Explorar la tienda
                  </Link>
                  <a
                    href={whatsappLink("Hola Vitalquimia, quiero asesoría para elegir un perfume.")}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cta-secondary"
                  >
                    Pedir asesoría
                  </a>
                </div>
                <div className="mt-8 flex flex-wrap items-center gap-4 text-xs uppercase tracking-[0.2em] text-stone">
                  <span className="rounded-full border border-[#d8c7af] bg-[#fffdf8] px-3 py-2">Lattafa</span>
                  <span className="rounded-full border border-[#d8c7af] bg-[#fffdf8] px-3 py-2">Afnan</span>
                  <span className="rounded-full border border-[#d8c7af] bg-[#fffdf8] px-3 py-2">Armaf</span>
                </div>
                <ul className="mt-8 flex gap-3" aria-label="Paleta de la marca">
                  {swatches.map((s) => (
                    <li key={s.hex} className="flex flex-col items-center gap-1.5">
                      <span className="h-9 w-9 rounded-sm shadow-sm ring-1 ring-[#d7c4a6]" style={{ background: s.hex }} />
                      <span className="text-[10px] uppercase tracking-[0.14em] text-stone">{s.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="lg:col-span-7">
                <HeroCollage lineup={newArrivals} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Houses */}
      <section id="casas" className="border-b border-sand bg-linen">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-10 gap-y-4 px-4 py-8 sm:px-6 lg:px-10">
          <span className="eyebrow text-stone">Casas en tienda</span>
          {houses
            .filter((h) => h !== "Línea árabe")
            .map((h) => (
              <Link
                key={h}
                href={`/tienda?h=${encodeURIComponent(h)}`}
                className="font-display text-lg tracking-[0.14em] text-oak transition hover:text-bronze-deep"
              >
                {h.toUpperCase()}
              </Link>
            ))}
        </div>
      </section>

      {/* New arrivals */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-10">
        <SectionHeading eyebrow="Recién llegados" title="Nuevos lanzamientos" href="/tienda" />
        <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
          {newArrivals.slice(0, 4).map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      </section>

      {/* Shop by gender */}
      <section className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 lg:px-10">
        <SectionHeading eyebrow="Encuentra tu estilo" title="Para cada esencia" />
        <div className={`mt-10 grid gap-4 sm:grid-cols-2 ${kits.length ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
          {genders.map((g) => (
            <Link
              key={g.name}
              href={`/tienda?g=${g.name}`}
              className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-sm p-6 text-cream"
              style={{ background: g.color }}
            >
              <span className="linen absolute inset-0 opacity-60" aria-hidden="true" />
              <span className="relative font-display text-2xl tracking-[0.1em]">{g.label.toUpperCase()}</span>
              <span className="relative mt-1 font-serif text-lg italic">{g.mood}</span>
              <span className="relative mt-4 text-xs uppercase tracking-[0.22em] opacity-90 transition group-hover:translate-x-1">
                Ver {products.filter((p) => p.gender === g.name && p.category === "Perfume").length} fragancias →
              </span>
            </Link>
          ))}
          {kits.length ? (
          <Link
            href="/tienda?c=Kit"
            className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-sm bg-olive p-6 text-cream"
          >
            <span className="linen absolute inset-0 opacity-60" aria-hidden="true" />
            <span className="relative font-display text-2xl tracking-[0.1em]">KITS</span>
            <span className="relative mt-1 font-serif text-lg italic">Sets listos para regalar</span>
            <span className="relative mt-4 text-xs uppercase tracking-[0.22em] opacity-90 transition group-hover:translate-x-1">
              Ver {products.filter((p) => p.category === "Kit").length} kits →
            </span>
          </Link>
          ) : null}
        </div>
      </section>

      {/* Editorial: Khamrah collection */}
      {khamrah.length > 0 ? (
        <section className="mt-24 bg-ink text-cream">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-12 lg:px-10">
            <div className="lg:col-span-4">
              <p className="eyebrow text-gold">Colección destacada</p>
              <h2 className="mt-4 font-display text-4xl leading-tight tracking-[0.06em]">KHAMRAH</h2>
              <p className="mt-2 font-serif text-2xl italic text-sand">de Lattafa</p>
              <p className="mt-6 max-w-sm font-light leading-relaxed text-sand">
                Una familia de fragancias cálidas, con versiones en caja y en cofre para regalar.
              </p>
              <Link
                href="/tienda?h=Lattafa"
                className="mt-8 inline-flex h-12 items-center rounded-full bg-bronze px-7 text-xs uppercase tracking-[0.22em] text-ink hover:bg-apricot"
              >
                Ver todo Lattafa
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:col-span-8 lg:grid-cols-4 [&_a]:text-cream [&_p]:text-sand">
              {khamrah.slice(0, 4).map((p) => (
                <ProductCard key={p.slug} product={p} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Kits */}
      {kits.length ? (
      <section className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 lg:px-10">
        <SectionHeading eyebrow="Para regalar" title="Kits y sets" href="/tienda?c=Kit" />
        <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
          {kits.map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      </section>
      ) : null}

      {/* Advice */}
      <section id="asesoria" className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 lg:px-10">
        <div className="grid overflow-hidden rounded-sm bg-linen md:grid-cols-2">
          <div className="p-8 sm:p-12">
            <p className="eyebrow text-bronze-deep">Asesoría personalizada</p>
            <h2 className="mt-4 font-display text-3xl leading-tight tracking-[0.05em] text-oak sm:text-4xl">
              ¿NO SABES CUÁL ELEGIR?
            </h2>
            <p className="mt-4 max-w-md font-light leading-relaxed text-stone">
              Cuéntanos qué perfumes te gustan, para qué ocasión lo quieres o para quién es el regalo. Te recomendamos opciones de nuestro catálogo por WhatsApp.
            </p>
            <a
              href={whatsappLink("Hola Vitalquimia, quiero asesoría para elegir un perfume.")}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex h-12 items-center rounded-full bg-oak px-7 text-xs uppercase tracking-[0.22em] text-cream hover:bg-ink"
            >
              Escribir por WhatsApp
            </a>
          </div>
          <ul className="grid gap-px bg-sand sm:grid-cols-1">
            {[
              ["Asesoría uno a uno", "Te ayudamos a elegir según tus gustos y tu presupuesto."],
              ["Caja o cofre", "Muchas fragancias vienen en caja o en cofre de regalo."],
              ["Envío rápido", "Despachamos tu pedido para que llegue cuanto antes."],
            ].map(([t, d]) => (
              <li key={t} className="flex flex-col justify-center bg-cream px-8 py-6">
                <span className="font-serif text-2xl text-ink">{t}</span>
                <span className="mt-1 text-sm text-stone">{d}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

function SectionHeading({ eyebrow, title, href }: { eyebrow: string; title: string; href?: string }) {
  return (
    <div className="flex items-end justify-between gap-6 border-b border-sand pb-5">
      <div>
        <p className="eyebrow text-bronze-deep">{eyebrow}</p>
        <h2 className="mt-3 font-display text-3xl tracking-[0.06em] text-oak sm:text-4xl">{title.toUpperCase()}</h2>
      </div>
      {href ? (
        <Link href={href} className="shrink-0 text-xs uppercase tracking-[0.22em] text-stone hover:text-bronze-deep">
          Ver todo →
        </Link>
      ) : null}
    </div>
  );
}
