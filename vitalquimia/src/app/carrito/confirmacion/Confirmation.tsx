"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { track } from "@/lib/analytics";
import { formatPrice, whatsappLink } from "@/lib/site";
import { orderMessage, type OrderSummary } from "@/lib/whatsapp-messages";

/**
 * El checkout deja aquí el resumen del pedido recién hecho. Vive solo en esta pestaña
 * (sessionStorage): el número VQ-… no se usa para consultar el pedido en el servidor, así nadie
 * puede ver datos de otro cliente adivinando un número.
 */
export const CONFIRMATION_KEY = "vitalquimia-pedido-confirmado";

export function Confirmation() {
  const [order, setOrder] = useState<OrderSummary | null | undefined>(undefined);

  useEffect(() => {
    let saved: OrderSummary | null = null;
    try {
      const raw = sessionStorage.getItem(CONFIRMATION_KEY);
      saved = raw ? (JSON.parse(raw) as OrderSummary) : null;
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lectura única de sessionStorage al montar
    setOrder(saved);
  }, []);

  if (order === undefined) return <p className="py-24 text-center text-stone">Cargando…</p>;

  if (!order?.id) {
    return (
      <div className="py-24 text-center">
        <p className="t-name text-lg">No encontramos un pedido reciente en esta pestaña</p>
        <p className="mt-2 text-sm text-stone">Si ya hiciste tu pedido, te escribiremos por WhatsApp para confirmarlo.</p>
        <Link href="/tienda" className="cta-primary mt-6">
          Ver la tienda
        </Link>
      </div>
    );
  }

  const units = order.lines.reduce((n, l) => n + l.qty, 0);

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-12 lg:gap-12">
      <section className="space-y-6 lg:col-span-7">
        <div className="rounded-2xl bg-white p-6 ring-1 ring-ink/10 sm:p-8">
          <p className="t-kicker">✓ Pedido recibido</p>
          <p className="mt-2 font-mono text-2xl text-ink sm:text-3xl">N.º {order.id}</p>
          <p className="mt-3 text-sm text-stone">
            Gracias, {order.cliente.nombre.split(" ")[0]}. Guarda este número por si necesitas preguntarnos por tu pedido.
          </p>
        </div>

        <div className="rounded-2xl bg-white p-6 ring-1 ring-ink/10 sm:p-8">
          <h2 className="t-section">Qué sigue</h2>
          <ol className="mt-4 space-y-4 text-sm">
            <Step n={1} title="Te escribimos por WhatsApp">
              Al <strong className="text-ink">{order.cliente.celular}</strong> para confirmar disponibilidad y costo de
              envío. No tienes que hacer nada más.
            </Step>
            <Step n={2} title="Confirmas y despachamos">
              Con tu confirmación preparamos el pedido y lo enviamos a {order.cliente.direccion}, {order.cliente.ciudad}.
            </Step>
            <Step n={3} title="Pagas">
              {order.pago === "Contra entrega" ? "En efectivo, al recibir tu pedido." : `Forma de pago: ${order.pago}.`}
            </Step>
          </ol>
        </div>
      </section>

      <aside className="h-fit rounded-2xl bg-[#F5E6DA] p-6 sm:p-8 lg:sticky lg:top-24 lg:col-span-5">
        <h2 className="t-section">
          Tu pedido · {units} {units === 1 ? "producto" : "productos"}
        </h2>
        <ul className="mt-4 space-y-2 text-sm">
          {order.lines.map((l, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="text-ink">
                {l.qty} × {l.name} <span className="text-stone">({l.variant})</span>
              </span>
              {l.total ? <span className="t-price text-ink">{formatPrice(l.total)}</span> : null}
            </li>
          ))}
        </ul>
        <dl className="mt-5 space-y-2 border-t border-ink/10 pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-stone">Envío</dt>
            <dd className="text-ink">{order.envioGratis ? "Gratis" : "Por confirmar"}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="t-kicker">Subtotal</dt>
            <dd className="t-price text-2xl text-ink">{formatPrice(order.subtotal)}</dd>
          </div>
        </dl>

        <a
          href={whatsappLink(orderMessage(order))}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("generate_lead", { method: "whatsapp_confirmacion", order_id: order.id, value: order.subtotal })}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-ink text-sm font-semibold text-shell transition hover:bg-[#52463f]"
        >
          <WhatsAppIcon className="h-4 w-4" /> ¿Quieres adelantarte? Escríbenos
        </a>
        <p className="t-note mt-2 text-center">Opcional: igual te escribimos nosotros.</p>
        <Link href="/tienda" className="mt-4 block text-center text-sm font-semibold text-ink underline underline-offset-4">
          Seguir viendo la tienda
        </Link>
      </aside>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-semibold text-shell">
        {n}
      </span>
      <span>
        <span className="t-name block text-[15px]">{title}</span>
        <span className="text-stone">{children}</span>
      </span>
    </li>
  );
}
