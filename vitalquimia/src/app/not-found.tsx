import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-32 text-center">
      <p className="t-kicker">Error 404</p>
      <h1 className="t-display mt-3 text-[2.25rem] sm:text-5xl">Esta esencia no existe</h1>
      <Link
        href="/tienda"
        className="cta-primary mt-8"
      >
        Volver a la tienda
      </Link>
    </div>
  );
}
