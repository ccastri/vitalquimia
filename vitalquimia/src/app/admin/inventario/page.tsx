import Link from "next/link";
import { Suspense } from "react";
import { requireOperatorInfo } from "@/lib/admin-session";
import { loadInventory } from "@/lib/inventory";
import { listMovements, stockEnabled } from "@/lib/stock";
import { lowStockThreshold, REASON_LABEL, stockLevel, type Movement } from "@/lib/stock-shared";
import { AdminHeader } from "../AdminHeader";
import { CountUpload } from "./CountUpload";
import { InventoryTable } from "./InventoryTable";

export const metadata = { title: "Inventario" };

const card = "rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]";

export default function InventoryPage() {
  return (
    <Suspense fallback={<p className="text-stone">Cargando inventario…</p>}>
      <Inventory />
    </Suspense>
  );
}

const dateTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

async function Inventory() {
  const { name, role } = await requireOperatorInfo();
  const header = <AdminHeader title="INVENTARIO" current="/admin/inventario" operator={name} />;
  if (!stockEnabled()) {
    return (
      <>
        {header}
        <p className="soft-panel mt-8 rounded-2xl px-5 py-4 text-stone">La tabla de pedidos no está configurada.</p>
      </>
    );
  }

  let data: Awaited<ReturnType<typeof loadInventory>>;
  let movements: Movement[];
  try {
    [data, movements] = await Promise.all([loadInventory(), listMovements()]);
  } catch (error) {
    return (
      <>
        {header}
        <p className="soft-panel mt-8 rounded-2xl px-5 py-4 text-stone">
          No se pudo leer el inventario: {error instanceof Error ? error.message : String(error)}. Revisa{" "}
          <Link href="/admin/estado" className="underline">
            Estado
          </Link>
          .
        </p>
      </>
    );
  }

  const threshold = lowStockThreshold();
  const levels = data.rows.map((r) => stockLevel(r.unidades, threshold));
  const count = (l: string) => levels.filter((x) => x === l).length;
  const isAdmin = role === "admin";

  return (
    <>
      {header}

      <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile label="✓ Disponibles" value={count("disponible")} note={`más de ${threshold} unidades`} />
        <Tile label="⚠ Stock bajo" value={count("bajo")} note={`${threshold} unidades o menos`} />
        <Tile label="✕ Agotados" value={count("agotado")} note="0 unidades: no se pueden pedir" />
        <Tile label="— Sin control" value={count("sin_control")} note="se venden sin límite" />
      </ul>

      {count("sin_control") === data.rows.length && (
        <p className="soft-panel mt-6 rounded-2xl px-5 py-4 text-sm text-ink/85">
          Todavía no hay stock registrado. {isAdmin ? "Descarga la plantilla de conteo, escribe las unidades y cárgala abajo." : "Un administrador debe cargar el primer conteo."}
        </p>
      )}

      <section className={`${card} mt-6`}>
        <h2 className="t-section text-[0.8rem] sm:text-[0.8rem]">Presentaciones</h2>
        <p className="t-note mt-1">
          Las unidades bajan al <strong>confirmar</strong> un pedido y vuelven si se cancela. «Por confirmar» son unidades en pedidos que todavía
          no se descuentan.
        </p>
        <InventoryTable rows={data.rows} threshold={threshold} isAdmin={isAdmin} />
      </section>

      {isAdmin && (
        <section className={`${card} mt-6`}>
          <h2 className="t-section text-[0.8rem] sm:text-[0.8rem]">Conteo físico con Excel</h2>
          <p className="t-note mt-1">Descarga la plantilla, escribe lo contado en «Conteo» y cárgala. Verás los cambios antes de aplicarlos.</p>
          <a href="/admin/inventario/plantilla" download className="cta-secondary mt-3 inline-flex h-10 ring-1 ring-ink/10">
            ⬇ Descargar plantilla de conteo
          </a>
          <CountUpload />
        </section>
      )}

      {data.orphans.length > 0 && (
        <section className={`${card} mt-6`}>
          <h2 className="t-section text-[0.8rem] sm:text-[0.8rem]">⚠ Stock de presentaciones que ya no están en el catálogo</h2>
          <p className="t-note mt-1">Pasa cuando cambia el id o la presentación de un producto. Traslada las unidades con un ajuste en la presentación nueva.</p>
          <ul className="mt-3 space-y-1 text-sm">
            {data.orphans.map((o) => (
              <li key={o.sku}>
                <code>{o.sku}</code> — {o.unidades} unidades
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${card} mt-6`}>
        <h2 className="t-section text-[0.8rem] sm:text-[0.8rem]">Movimientos recientes</h2>
        {movements.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="t-kicker text-left">
                  <th className="py-2 font-bold">Fecha</th>
                  <th className="py-2 font-bold">Presentación</th>
                  <th className="py-2 font-bold">Motivo</th>
                  <th className="py-2 text-right font-bold">Cambio</th>
                  <th className="py-2 text-right font-bold">Saldo</th>
                  <th className="py-2 font-bold">Quién</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.creado + m.sku} className="border-t border-ink/[0.06] align-top">
                    <td className="t-note whitespace-nowrap py-2 pr-3">{dateTime.format(new Date(m.creado))}</td>
                    <td className="py-2 pr-3">{m.nombre}</td>
                    <td className="py-2 pr-3">
                      {REASON_LABEL[m.motivo] ?? m.motivo}
                      {m.ref && <span className="ml-1 font-semibold text-ink">{m.ref}</span>}
                      {m.nota && <span className="t-note block">{m.nota}</span>}
                    </td>
                    <td className="t-price py-2 text-right tabular-nums">{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                    <td className="t-price py-2 text-right tabular-nums">{m.saldo ?? "—"}</td>
                    <td className="py-2 pl-3 text-ink/80">{m.por}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="t-note mt-3">Todavía no hay movimientos.</p>
        )}
      </section>
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <li className={card}>
      <p className="t-kicker">{label}</p>
      <p className="t-display mt-2 text-3xl tabular-nums">{value}</p>
      <p className="t-note mt-1">{note}</p>
    </li>
  );
}
