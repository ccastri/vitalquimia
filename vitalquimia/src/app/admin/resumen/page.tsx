import Link from "next/link";
import { Suspense } from "react";
import { requireOperatorInfo } from "@/lib/admin-session";
import { computeStats, type Stats } from "@/lib/order-stats";
import { listOrdersSince, ordersEnabled } from "@/lib/orders";
import { formatPrice } from "@/lib/site";
import { AdminHeader } from "../AdminHeader";

export const metadata = { title: "Resumen" };

const PERIODS = [7, 30, 90] as const;

export default function SummaryPage({ searchParams }: PageProps<"/admin/resumen">) {
  return (
    <Suspense fallback={<p className="text-stone">Calculando…</p>}>
      <Summary searchParams={searchParams} />
    </Suspense>
  );
}

async function Summary({ searchParams }: { searchParams: PageProps<"/admin/resumen">["searchParams"] }) {
  const { name, role } = await requireOperatorInfo();
  const sp = await searchParams;
  const dias = PERIODS.find((p) => String(p) === sp.dias) ?? 30;

  const header = <AdminHeader title="RESUMEN" current="/admin/resumen" operator={name} />;
  if (!ordersEnabled()) {
    return (
      <>
        {header}
        <p className="soft-panel mt-8 rounded-2xl px-5 py-4 text-stone">La tabla de pedidos no está configurada.</p>
      </>
    );
  }

  // Período: los últimos `dias` días completos hasta ahora, y el período anterior para comparar.
  const now = new Date();
  const from = new Date(now.getTime() - dias * 86_400_000);
  const prevFrom = new Date(from.getTime() - dias * 86_400_000);
  let current: Stats;
  let previous: Stats;
  try {
    const orders = await listOrdersSince(prevFrom.toISOString());
    current = computeStats(orders, from, now);
    previous = computeStats(orders, prevFrom, from);
  } catch (error) {
    return (
      <>
        {header}
        <p className="soft-panel mt-8 rounded-2xl px-5 py-4 text-stone">
          No se pudieron leer los pedidos: {error instanceof Error ? error.message : String(error)}. Revisa{" "}
          <Link href="/admin/estado" className="underline">
            Estado
          </Link>
          .
        </p>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <nav aria-label="Período" className="inline-flex rounded-lg bg-white p-1 shadow-[0_6px_20px_rgba(58,50,45,0.05)] ring-1 ring-ink/[0.06]">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={`/admin/resumen?dias=${p}`}
              aria-current={p === dias ? "page" : undefined}
              className={`rounded-md px-4 py-1.5 text-[13px] font-semibold transition ${p === dias ? "bg-ink text-shell" : "text-stone hover:text-ink"}`}
            >
              {p} días
            </Link>
          ))}
        </nav>
        <p className="t-note">Comparado con los {dias} días anteriores.</p>
        {role === "admin" && (
          <a href={`/admin/pedidos/exportar?dias=${dias}`} download className="cta-secondary ml-auto h-10 ring-1 ring-ink/10">
            ⬇ Exportar pedidos (Excel)
          </a>
        )}
      </div>

      <ul className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile label="Ventas confirmadas" value={formatPrice(current.ventas)} now={current.ventas} before={previous.ventas} />
        <Tile label="Pedidos vendidos" value={String(current.vendidos)} now={current.vendidos} before={previous.vendidos} note={`de ${current.recibidos} recibidos`} />
        <Tile label="Ticket promedio" value={current.ticket ? formatPrice(current.ticket) : "—"} now={current.ticket} before={previous.ticket} />
        <Tile
          label="Tiempo en confirmar"
          value={current.horasConfirmar === null ? "—" : hours(current.horasConfirmar)}
          now={current.horasConfirmar ?? 0}
          before={previous.horasConfirmar ?? 0}
          lowerIsBetter
          note="mediana desde que llega"
        />
      </ul>

      <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <section className="rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
          <h2 className="t-section text-[0.8rem] sm:text-[0.8rem]">Ventas confirmadas por día</h2>
          <DailyBars days={current.porDia} />
        </section>

        <section className="rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
          <h2 className="t-section text-[0.8rem] sm:text-[0.8rem]">Qué pasa con los pedidos</h2>
          <dl className="mt-4 space-y-2.5 text-sm">
            <Row label="✓ Terminan en venta" value={current.conversion === null ? "—" : `${current.conversion} %`} />
            <Row label="● Siguen por confirmar" value={String(current.porConfirmar)} />
            <Row label="… Sin respuesta" value={String(current.sinRespuesta)} />
            <Row label="✕ Cancelados" value={String(current.cancelados)} />
            <Row label="Tienda web / registrados a mano" value={`${current.origen.web} / ${current.origen.manual}`} />
          </dl>
          <p className="t-note mt-3">«Terminan en venta» no cuenta los que aún están por confirmar.</p>
        </section>
      </div>

      <section className="mt-6 rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
        <h2 className="t-section text-[0.8rem] sm:text-[0.8rem]">Más vendidos (pedidos confirmados)</h2>
        {current.top.length ? (
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="t-kicker text-left">
                <th className="py-2 font-bold">Producto</th>
                <th className="py-2 text-right font-bold">Unidades</th>
                <th className="py-2 text-right font-bold">Ventas</th>
              </tr>
            </thead>
            <tbody>
              {current.top.map((p) => (
                <tr key={p.nombre} className="border-t border-ink/[0.06]">
                  <td className="t-name py-2 text-[13px]">{p.nombre}</td>
                  <td className="t-price py-2 text-right">{p.unidades}</td>
                  <td className="t-price py-2 text-right text-ink/75">{formatPrice(p.ventas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="t-note mt-3">Todavía no hay pedidos confirmados en este período.</p>
        )}
      </section>
    </>
  );
}

const hours = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h.toFixed(1).replace(".", ",")} h` : `${Math.round(h / 24)} días`);

function Tile({
  label,
  value,
  now,
  before,
  note,
  lowerIsBetter = false,
}: {
  label: string;
  value: string;
  now: number;
  before: number;
  note?: string;
  lowerIsBetter?: boolean;
}) {
  const change = before ? Math.round(((now - before) / before) * 100) : null;
  const good = change !== null && (lowerIsBetter ? change < 0 : change > 0);
  return (
    <li className="rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
      <p className="t-kicker">{label}</p>
      <p className="t-display mt-2 text-3xl tabular-nums">{value}</p>
      <p className="t-note mt-1">
        {change === null || change === 0 ? (
          "Sin comparación"
        ) : (
          <span className={good ? "text-olive-deep" : "text-bronze-deep"}>
            {change > 0 ? "▲" : "▼"} {Math.abs(change)} % {good ? "mejor" : "peor"} que antes
          </span>
        )}
        {note && <span className="block">{note}</span>}
      </p>
    </li>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-ink/[0.06] pb-2 last:border-0">
      <dt className="text-ink/80">{label}</dt>
      <dd className="t-price text-ink">{value}</dd>
    </div>
  );
}

const dayLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtDay = (d: string) => dayLabel.format(new Date(`${d}T12:00:00Z`));

/** Barras por día: una sola serie (sin leyenda), tope redondeado, valor al pasar el mouse o con el teclado. */
function DailyBars({ days }: { days: Stats["porDia"] }) {
  const max = Math.max(...days.map((d) => d.ventas), 0);
  const best = days.reduce((a, b) => (b.ventas > a.ventas ? b : a), days[0]);
  return (
    <>
      <p className="t-note mt-1">
        {max ? (
          <>
            Mejor día: <strong className="text-ink">{fmtDay(best.dia)}</strong> con {formatPrice(best.ventas)}.
          </>
        ) : (
          "Sin ventas confirmadas en este período."
        )}
      </p>
      <div className="relative mt-4">
        <span className="t-note absolute -top-1 left-0">{max ? formatPrice(max) : ""}</span>
        <div className="flex h-44 items-end gap-[2px] border-b border-ink/15 pt-5" role="img" aria-label="Ventas confirmadas por día; la tabla de abajo tiene los valores">
          {days.map((d) => (
            <div key={d.dia} tabIndex={0} className="group relative flex h-full flex-1 items-end focus:outline-none">
              <div
                className="w-full rounded-t-[4px] bg-bronze transition-opacity group-hover:opacity-80 group-focus:opacity-80"
                style={{ height: d.ventas ? `${Math.max(2, (d.ventas / max) * 100)}%` : "2px", opacity: d.ventas ? undefined : 0.25 }}
              />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] text-shell shadow-lg group-hover:block group-focus:block">
                {fmtDay(d.dia)} · {formatPrice(d.ventas)} · {d.recibidos} {d.recibidos === 1 ? "pedido" : "pedidos"}
              </span>
            </div>
          ))}
        </div>
        <div className="t-note mt-1 flex justify-between">
          <span>{days[0] && fmtDay(days[0].dia)}</span>
          <span>{days.at(-1) && fmtDay(days.at(-1)!.dia)}</span>
        </div>
      </div>
      <details className="t-note mt-3">
        <summary className="cursor-pointer">Ver como tabla</summary>
        <table className="mt-2 w-full">
          <tbody>
            {days
              .filter((d) => d.recibidos)
              .map((d) => (
                <tr key={d.dia} className="border-t border-ink/[0.06]">
                  <td className="py-1">{fmtDay(d.dia)}</td>
                  <td className="py-1 text-right">{d.recibidos} pedidos</td>
                  <td className="py-1 text-right">{formatPrice(d.ventas)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
