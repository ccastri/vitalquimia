import Link from "next/link";
import { logout } from "./actions";

const TABS = [
  { href: "/admin/pedidos", label: "Pedidos" },
  { href: "/admin/inventario", label: "Inventario" },
  { href: "/admin/resumen", label: "Resumen" },
  { href: "/admin/campanas", label: "Campañas" },
  { href: "/admin", label: "Catálogo" },
  { href: "/admin/estado", label: "Estado" },
] as const;

/** Encabezado común del panel: título, pestañas y sesión. */
export function AdminHeader({ title, current, operator }: { title: string; current: string; operator: string }) {
  return (
    <div className="soft-panel rounded-[2rem] px-5 py-6 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow text-bronze-deep">Panel de operadores</p>
          <h1 className="mt-3 font-display text-3xl tracking-[0.06em] text-oak sm:text-4xl">{title}</h1>
        </div>
        <form action={logout} className="flex items-center gap-3 text-sm text-stone">
          <span>
            Sesión: <strong className="text-oak">{operator}</strong>
          </span>
          <button type="submit" className="cta-secondary h-10">
            Salir
          </button>
        </form>
      </div>
      <nav aria-label="Secciones del panel" className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={current === t.href ? "page" : undefined}
            className={`rounded-md px-4 py-2 text-[13px] font-semibold transition ${
              current === t.href ? "bg-ink text-shell" : "bg-white/70 text-ink hover:bg-white"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
