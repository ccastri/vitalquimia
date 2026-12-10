import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireOperator } from "@/lib/admin-session";
import { getOrder, ordersEnabled } from "@/lib/orders";
import { formatPrice, site } from "@/lib/site";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "Hoja de empaque" };

// Al imprimir solo sale la hoja: se ocultan el encabezado y el pie de la tienda.
const PRINT_CSS = `
@media print {
  @page { size: auto; margin: 12mm; }
  body * { visibility: hidden !important; }
  .print-sheet, .print-sheet * { visibility: visible !important; }
  .print-sheet { position: absolute; inset: 0; box-shadow: none !important; border: 0 !important; }
  .no-print { display: none !important; }
}`;

export default function PrintPage({ params }: PageProps<"/admin/pedidos/[id]/imprimir">) {
  return (
    <Suspense fallback={<p className="text-stone">Preparando la hoja…</p>}>
      <Sheet params={params} />
    </Suspense>
  );
}

async function Sheet({ params }: { params: PageProps<"/admin/pedidos/[id]/imprimir">["params"] }) {
  await requireOperator();
  const { id } = await params;
  if (!ordersEnabled() || !/^VQ-\d{6}-[A-Z0-9]{4}$/.test(id)) notFound();
  const o = await getOrder(id);
  if (!o) notFound();
  const units = o.items.reduce((n, i) => n + i.cantidad, 0);
  const date = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "long" }).format(new Date(o.creado));

  return (
    <>
      <style>{PRINT_CSS}</style>
      <div className="no-print mb-6 flex flex-wrap items-center gap-3">
        <PrintButton />
        <span className="t-note">Sale solo la hoja, sin el resto de la página. Una copia para la caja y otra para el mensajero.</span>
      </div>
      <article className="print-sheet mx-auto max-w-3xl rounded-xl border border-ink/[0.06] bg-white p-8 text-ink shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
        <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-4">
          <div>
            <p className="font-display text-2xl tracking-[0.08em]">{site.name.toUpperCase()}</p>
            <p className="t-note">{site.tagline}</p>
          </div>
          <div className="text-right">
            <p className="t-kicker">Pedido</p>
            <p className="font-mono text-2xl font-bold">{o.id}</p>
            <p className="t-note">{date}</p>
          </div>
        </header>

        <section className="mt-6">
          <p className="t-kicker">Entregar a</p>
          <p className="mt-1 text-2xl font-bold leading-tight">{o.cliente.nombre}</p>
          <p className="mt-1 text-lg">
            {o.cliente.direccion}
            {o.cliente.barrio ? `, barrio ${o.cliente.barrio}` : ""}
          </p>
          <p className="text-lg font-semibold">
            {o.cliente.ciudad}, {o.cliente.departamento}
          </p>
          <p className="mt-1 text-lg">Cel. {o.cliente.celular.replace(/^(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3")}</p>
          {o.cliente.notas && <p className="mt-2 rounded-lg border border-ink/20 px-3 py-2">Indicaciones: {o.cliente.notas}</p>}
        </section>

        <section className="mt-6 grid grid-cols-2 gap-4 rounded-lg border-2 border-ink px-4 py-3">
          <div>
            <p className="t-kicker">Pago</p>
            <p className="text-lg font-bold">
              {o.pago === "contraentrega" ? `Contra entrega: cobrar ${formatPrice(o.subtotal)}` : `${o.pago} · ${formatPrice(o.subtotal)}`}
            </p>
            <p className="t-note">Envío {o.envioGratis ? "gratis" : "según lo acordado con el cliente"}</p>
          </div>
          <div>
            <p className="t-kicker">Despacho</p>
            <p className="text-lg font-bold">{o.envio ? o.envio.transportadora : "—"}</p>
            {o.envio?.guia && <p>Guía {o.envio.guia}</p>}
          </div>
        </section>

        <section className="mt-6">
          <p className="t-kicker">Contenido de la caja · {units} {units === 1 ? "unidad" : "unidades"}</p>
          <table className="mt-2 w-full text-left">
            <thead>
              <tr className="border-b border-ink/30 text-sm">
                <th className="w-10 py-2">✓</th>
                <th className="w-14 py-2">Cant.</th>
                <th className="py-2">Producto</th>
                <th className="py-2">Presentación</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {o.items.map((i) => (
                <tr key={`${i.slug}-${i.varianteId}`} className="border-b border-ink/10">
                  <td className="py-2.5">
                    <span aria-hidden className="inline-block size-5 rounded border-2 border-ink" />
                  </td>
                  <td className="py-2.5 text-lg font-bold">{i.cantidad}</td>
                  <td className="py-2.5 font-semibold">{i.nombre}</td>
                  <td className="py-2.5">{i.variante}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatPrice(i.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} className="pt-3 text-right font-bold">
                  Total
                </td>
                <td className="pt-3 text-right text-lg font-bold tabular-nums">{formatPrice(o.subtotal)}</td>
              </tr>
            </tfoot>
          </table>
        </section>

        <footer className="mt-10 grid grid-cols-2 gap-8 text-sm">
          <p className="border-t border-ink/40 pt-2">Empacado por</p>
          <p className="border-t border-ink/40 pt-2">Recibido por (nombre y firma)</p>
        </footer>
      </article>
    </>
  );
}
