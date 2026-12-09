import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-32 text-center">
      <p className="eyebrow text-bronze-deep">404</p>
      <h1 className="mt-4 font-display text-3xl tracking-[0.06em] text-oak">ESTA ESENCIA NO EXISTE</h1>
      <Link
        href="/tienda"
        className="mt-8 inline-flex h-12 items-center rounded-full bg-oak px-7 text-xs uppercase tracking-[0.22em] text-cream hover:bg-ink"
      >
        Volver a la tienda
      </Link>
    </div>
  );
}
