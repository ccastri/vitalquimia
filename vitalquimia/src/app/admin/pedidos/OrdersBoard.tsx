"use client";

import { useMemo, useState, useTransition } from "react";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import {
  ORDER_STATES,
  STALE_HOURS,
  STATE_LABEL,
  type Order,
  type OrderState,
  type StateEvent,
} from "@/lib/orders-shared";
import { formatPrice } from "@/lib/site";
import { customerMessage } from "@/lib/whatsapp-messages";
import { changeOrderState } from "../actions";

const STATE_ICON: Record<OrderState, string> = {
  nuevo: "●",
  confirmado: "✓",
  enviado: "➜",
  entregado: "✔",
  sin_respuesta: "…",
  cancelado: "✕",
};

const STATE_CLASS: Record<OrderState, string> = {
  nuevo: "bg-peach text-ink",
  confirmado: "bg-cream text-oak ring-1 ring-sand",
  enviado: "bg-cream text-bronze-deep ring-1 ring-sand",
  entregado: "bg-cream text-olive-deep ring-1 ring-sand",
  sin_respuesta: "bg-cream text-stone ring-1 ring-sand",
  cancelado: "bg-cream text-stone ring-1 ring-sand line-through",
};

/** Enlace de WhatsApp al cliente con el mensaje preparado para el estado del pedido. */
function customerLink(o: Order) {
  const lines = o.items.map((i) => ({ qty: i.cantidad, name: i.nombre, variant: i.variante, total: i.total }));
  return `https://wa.me/57${o.cliente.celular}?text=${encodeURIComponent(customerMessage(o, lines, o.estado))}`;
}

/** Horas que lleva un pedido "Por confirmar" (null si no está en ese estado). */
const waitingHours = (o: Order, now: number) =>
  o.estado === "nuevo" ? (now - new Date(o.creado).getTime()) / 3_600_000 : null;

const waitingText = (h: number) => (h < 48 ? `hace ${Math.floor(h)} h` : `hace ${Math.floor(h / 24)} días`);

const dateFmt = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "medium",
  timeStyle: "short",
});

export function OrdersBoard({ initialOrders }: { initialOrders: Order[] }) {
  const [orders, setOrders] = useState(initialOrders);
  const [filter, setFilter] = useState<OrderState | "todos">("todos");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [now] = useState(() => Date.now());

  const counts = useMemo(() => {
    const c = Object.fromEntries(ORDER_STATES.map((s) => [s, 0])) as Record<OrderState, number>;
    for (const o of orders) c[o.estado]++;
    return c;
  }, [orders]);

  const stale = useMemo(
    () => orders.filter((o) => (waitingHours(o, now) ?? 0) >= STALE_HOURS).length,
    [orders, now],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter(
      (o) =>
        (filter === "todos" || o.estado === filter) &&
        (!q || `${o.id} ${o.cliente.nombre} ${o.cliente.celular} ${o.cliente.ciudad}`.toLowerCase().includes(q)),
    );
  }, [orders, filter, query]);

  const replace = (order: Order) => setOrders((all) => all.map((o) => (o.id === order.id ? order : o)));

  const change = (order: Order, estado: OrderState) =>
    startTransition(async () => {
      const res = await changeOrderState(order.id, order.estado, estado);
      if (res.status === "ok") {
        replace(res.order);
        setFlash({ ok: true, text: `${order.id}: ${STATE_LABEL[estado]}.` });
      } else if (res.status === "conflict") {
        replace(res.order);
        setFlash({
          ok: false,
          text: `${order.id} ya fue cambiado a «${STATE_LABEL[res.order.estado]}»${res.order.actualizadoPor ? ` por ${res.order.actualizadoPor}` : ""}. Revisa y vuelve a intentar.`,
        });
      } else if (res.status === "missing") {
        setFlash({ ok: false, text: `${order.id} ya no existe.` });
      } else {
        setFlash({ ok: false, text: res.error });
      }
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por número, cliente, celular o ciudad…"
          aria-label="Buscar pedido"
          className="admin-input max-w-sm flex-1"
        />
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as OrderState | "todos")}
          aria-label="Filtrar por estado"
          className="admin-input w-auto"
        >
          <option value="todos">Todos ({orders.length})</option>
          {ORDER_STATES.map((s) => (
            <option key={s} value={s}>
              {STATE_LABEL[s]} ({counts[s]})
            </option>
          ))}
        </select>
      </div>

      {stale > 0 && (
        <p className="rounded-xl bg-peach px-4 py-3 text-sm text-ink">
          <strong>⏰ {stale} {stale === 1 ? "pedido lleva" : "pedidos llevan"} más de {STALE_HOURS} h por confirmar.</strong>{" "}
          Escríbele al cliente (botón «Escribir al cliente» en el detalle) o márcalo como «Sin respuesta».
        </p>
      )}

      <p role="status" className="min-h-5 text-sm text-stone">
        {flash ? (
          <span className={flash.ok ? "text-olive-deep" : "font-semibold text-red-700"}>
            {flash.ok ? "✓" : "⚠"} {flash.text}
          </span>
        ) : (
          `${visible.length} pedidos`
        )}
      </p>

      <ul className="divide-y divide-sand overflow-hidden rounded-2xl border border-sand bg-cream/70">
        {visible.map((o) => {
          const expanded = open === o.id;
          const units = o.items.reduce((n, i) => n + i.cantidad, 0);
          const waiting = waitingHours(o, now);
          const late = waiting !== null && waiting >= STALE_HOURS;
          return (
            <li key={o.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : o.id)}
                  aria-expanded={expanded}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate font-medium text-ink">
                    <span className="font-mono text-sm">{o.id}</span> · {o.cliente.nombre}
                  </p>
                  <p className="truncate text-sm text-stone">
                    {dateFmt.format(new Date(o.creado))} · {o.cliente.ciudad} · {units}{" "}
                    {units === 1 ? "unidad" : "unidades"}
                    {waiting !== null && (
                      <span className={late ? "font-semibold text-red-700" : ""}>
                        {" "}
                        · {late ? "⏰ " : ""}por confirmar {waitingText(waiting)}
                      </span>
                    )}
                  </p>
                </button>
                <p className="w-28 text-right text-sm text-oak">{formatPrice(o.subtotal)}</p>
                <span className={`w-28 rounded-full px-2 py-1 text-center text-xs font-semibold ${STATE_CLASS[o.estado]}`}>
                  <span aria-hidden>{STATE_ICON[o.estado]}</span> {STATE_LABEL[o.estado]}
                </span>
                <select
                  value={o.estado}
                  disabled={pending}
                  onChange={(e) => change(o, e.target.value as OrderState)}
                  aria-label={`Cambiar estado de ${o.id}`}
                  className="admin-input w-36"
                >
                  {ORDER_STATES.map((s) => (
                    <option key={s} value={s}>
                      {STATE_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>

              {expanded && (
                <div className="mt-4 grid gap-4 rounded-xl bg-white p-4 text-sm ring-1 ring-sand sm:grid-cols-2">
                  <div>
                    <p className="eyebrow text-[0.62rem] text-stone">Entrega</p>
                    <p className="mt-1 text-ink">{o.cliente.nombre}</p>
                    <p className="text-stone">{o.cliente.celular}</p>
                    <p className="text-stone">
                      {o.cliente.direccion}
                      {o.cliente.barrio ? `, barrio ${o.cliente.barrio}` : ""}
                    </p>
                    <p className="text-stone">
                      {o.cliente.ciudad}, {o.cliente.departamento}
                    </p>
                    {o.cliente.notas && <p className="mt-1 text-stone">Indicaciones: {o.cliente.notas}</p>}
                    <p className="mt-2 text-stone">
                      Pago: {o.pago === "contraentrega" ? "Contra entrega" : o.pago} · Envío:{" "}
                      {o.envioGratis ? "gratis" : "por confirmar"}
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow text-[0.62rem] text-stone">Productos</p>
                    <ul className="mt-1 space-y-1">
                      {o.items.map((i) => (
                        <li key={`${i.slug}-${i.varianteId}`} className="flex justify-between gap-3">
                          <span className="text-ink">
                            {i.cantidad} × {i.nombre} <span className="text-stone">({i.variante})</span>
                          </span>
                          <span className="text-oak">{formatPrice(i.total)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 flex justify-between border-t border-sand pt-2 font-semibold text-ink">
                      <span>Subtotal</span>
                      <span>{formatPrice(o.subtotal)}</span>
                    </p>
                  </div>
                  <History order={o} />
                  <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                    <a
                      href={customerLink(o)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cta-primary inline-flex h-10 items-center gap-2"
                    >
                      <WhatsAppIcon className="h-4 w-4" /> Escribir al cliente
                    </a>
                    <span className="text-xs text-stone">
                      Abre WhatsApp con un mensaje para «{STATE_LABEL[o.estado]}» que puedes editar antes de enviar.
                    </span>
                  </div>
                </div>
              )}
            </li>
          );
        })}
        {!visible.length && <li className="px-4 py-6 text-center text-stone">Sin pedidos.</li>}
      </ul>
    </div>
  );
}

/** Línea de tiempo de los cambios de estado, del más reciente al más antiguo. */
function History({ order }: { order: Order }) {
  // Pedidos guardados antes del historial: se reconstruye lo que se sabe (creación y último cambio).
  const events: StateEvent[] = order.historial?.length
    ? order.historial
    : [
        { estado: "nuevo", por: "cliente", en: order.creado },
        ...(order.actualizado && order.estado !== "nuevo"
          ? [{ estado: order.estado, por: order.actualizadoPor ?? "—", en: order.actualizado }]
          : []),
      ];
  return (
    <div className="sm:col-span-2">
      <p className="eyebrow text-[0.62rem] text-stone">Seguimiento</p>
      <ol className="mt-2 space-y-2 border-l-2 border-sand pl-4">
        {[...events].reverse().map((e, i) => (
          <li key={`${e.en}-${i}`} className="relative">
            <span
              aria-hidden
              className={`absolute -left-[1.4rem] top-1 size-2.5 rounded-full ${i === 0 ? "bg-bronze" : "bg-sand"}`}
            />
            <p className="text-ink">
              <span aria-hidden>{STATE_ICON[e.estado]}</span> <strong>{STATE_LABEL[e.estado]}</strong>
              <span className="text-stone">
                {" "}
                · {dateFmt.format(new Date(e.en))} · {e.por === "cliente" ? "pedido del cliente" : `por ${e.por}`}
              </span>
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
