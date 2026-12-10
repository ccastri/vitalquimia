"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useCatalog } from "@/components/CatalogProvider";
import { ProductImage } from "@/components/ProductImage";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import {
  CARRIERS,
  EDITABLE_STATES,
  ORDER_STATES,
  STALE_HOURS,
  STATE_LABEL,
  type Order,
  type OrderLine,
  type OrderState,
  type Shipment,
  type StateEvent,
} from "@/lib/orders-shared";
import { formatPrice } from "@/lib/site";
import { toneOf } from "@/lib/tones";
import { customerMessage } from "@/lib/whatsapp-messages";
import { addNote, changeOrderState, eraseCustomer, loadOlderOrders, refreshOrders } from "../actions";
import { ManualOrder } from "./ManualOrder";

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

/** Columnas de estados cerrados: muestran solo los más recientes para no crecer sin fin. */
const CLOSED: OrderState[] = ["entregado", "cancelado", "sin_respuesta"];
const COLUMN_PAGE = 20;

const DRAG_TYPE = "application/x-vitalquimia-pedido";

/** Enlace de WhatsApp al cliente con el mensaje preparado para el estado del pedido. */
function customerLink(o: Order) {
  const lines = o.items.map((i) => ({ qty: i.cantidad, name: i.nombre, variant: i.variante, total: i.total }));
  return `https://wa.me/57${o.cliente.celular}?text=${encodeURIComponent(customerMessage(o, lines, o.estado))}`;
}

/** Horas que lleva un pedido "Por confirmar" (null si no está en ese estado). */
const waitingHours = (o: Order, now: number) =>
  o.estado === "nuevo" ? (now - new Date(o.creado).getTime()) / 3_600_000 : null;

const waitingText = (h: number) => (h < 48 ? `hace ${Math.floor(h)} h` : `hace ${Math.floor(h / 24)} días`);

const units = (o: Order) => o.items.reduce((n, i) => n + i.cantidad, 0);

const dateFmt = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "medium",
  timeStyle: "short",
});

type View = "tablero" | "lista";

/** Cada cuánto se vuelve a leer la tabla con la pestaña visible (y siempre al volver a ella). */
const REFRESH_MS = 45_000;

export function OrdersBoard({ initialOrders, initialCursor }: { initialOrders: Order[]; initialCursor: string | null }) {
  const [orders, setOrders] = useState(initialOrders);
  const [view, setView] = useState<View>("tablero");
  // Pedidos más antiguos que los 300 recientes: se cargan a pedido.
  const [cursor, setCursor] = useState(initialCursor);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // En el celular el tablero no cabe: se abre en Lista (el operador puede cambiarlo).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende del tamaño de pantalla, que solo existe en el navegador
    if (window.matchMedia("(max-width: 767px)").matches) setView("lista");
  }, []);
  const [filter, setFilter] = useState<OrderState | "todos">("todos");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState<Set<string>>(() => new Set());
  const [, startTransition] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);
  const [shipping, setShipping] = useState<Order | null>(null);
  // Pedidos que llegaron mientras el panel estaba abierto: se marcan hasta abrirlos.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const [sync, setSync] = useState<{ at: number; failed: boolean; busy: boolean }>(() => ({ at: Date.now(), failed: false, busy: false }));
  const known = useRef(new Set(initialOrders.map((o) => o.id)));
  const savingRef = useRef(saving);
  useEffect(() => {
    savingRef.current = saving;
  }, [saving]);

  /** Vuelve a leer los pedidos. No pisa las tarjetas que se están guardando en este momento. */
  const refresh = useCallback(async () => {
    setSync((s) => ({ ...s, busy: true }));
    let res: Awaited<ReturnType<typeof refreshOrders>>;
    try {
      res = await refreshOrders();
    } catch {
      res = { ok: false, error: "" };
    }
    if (!res.ok) {
      setSync((s) => ({ ...s, failed: true, busy: false }));
      return;
    }
    const incoming = res.orders.filter((o) => !known.current.has(o.id));
    for (const o of res.orders) known.current.add(o.id);
    setOrders((prev) => {
      const local = new Map(prev.map((o) => [o.id, o]));
      const ids = new Set(res.orders.map((o) => o.id));
      // El índice por fecha tarda un instante en ver un pedido recién creado aquí: se conserva.
      const justCreated = prev.filter((o) => !ids.has(o.id) && Date.now() - new Date(o.creado).getTime() < 120_000);
      // Los anteriores que el operador cargó a mano (más viejos que esta página) también se conservan.
      const oldest = res.orders.at(-1)?.creado ?? "";
      const older = prev.filter((o) => !ids.has(o.id) && o.creado < oldest);
      return [...justCreated, ...res.orders.map((o) => (savingRef.current.has(o.id) ? (local.get(o.id) ?? o) : o)), ...older];
    });
    if (incoming.length) {
      setFresh((f) => new Set([...f, ...incoming.map((o) => o.id)]));
      setFlash({
        ok: true,
        text: incoming.length === 1 ? `🔔 Pedido nuevo: ${incoming[0].id} de ${incoming[0].cliente.nombre}.` : `🔔 ${incoming.length} pedidos nuevos.`,
      });
    }
    setNow(Date.now());
    setSync({ at: Date.now(), failed: false, busy: false });
  }, []);

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) void refresh();
    };
    const id = window.setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  // La pestaña muestra cuántos pedidos llegaron sin abrir: "(2) Pedidos".
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = fresh.size ? `(${fresh.size}) ${base}` : base;
  }, [fresh]);

  const openOrder = (id: string | null) => {
    setOpen(id);
    if (id) setFresh((f) => (f.has(id) ? new Set([...f].filter((x) => x !== id)) : f));
  };

  const loadOlder = async () => {
    if (!cursor) return;
    setLoadingOlder(true);
    const res = await loadOlderOrders(cursor).catch(() => ({ ok: false as const, error: "Revisa la conexión." }));
    setLoadingOlder(false);
    if (!res.ok) return setFlash({ ok: false, text: res.error });
    for (const o of res.orders) known.current.add(o.id);
    setOrders((all) => {
      const ids = new Set(all.map((o) => o.id));
      return [...all, ...res.orders.filter((o) => !ids.has(o.id))];
    });
    setCursor(res.next);
    setFlash({ ok: true, text: `${res.orders.length} pedidos anteriores cargados.` });
  };

  const created = (o: Order) => {
    known.current.add(o.id);
    setOrders((all) => [o, ...all]);
    setCreating(false);
    setFlash({ ok: true, text: `${o.id} registrado para ${o.cliente.nombre}. Está en «Por confirmar».` });
  };

  const actions = useMemo(
    () => ({
      updated: (o: Order) => setOrders((all) => all.map((x) => (x.id === o.id ? o : x))),
      edit: (o: Order) => setEditing(o),
      reload: () => void refresh(),
    }),
    [refresh],
  );

  const counts = useMemo(() => {
    const c = Object.fromEntries(ORDER_STATES.map((s) => [s, 0])) as Record<OrderState, number>;
    for (const o of orders) c[o.estado]++;
    return c;
  }, [orders]);

  const stale = useMemo(
    () => orders.filter((o) => (waitingHours(o, now) ?? 0) >= STALE_HOURS).length,
    [orders, now],
  );

  /** Búsqueda (ambas vistas) y filtro de estado (solo lista: en el tablero cada estado es una columna). */
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter(
      (o) =>
        (view === "tablero" || filter === "todos" || o.estado === filter) &&
        (!q || `${o.id} ${o.cliente.nombre} ${o.cliente.celular} ${o.cliente.ciudad}`.toLowerCase().includes(q)),
    );
  }, [orders, filter, query, view]);

  const replace = (order: Order) => setOrders((all) => all.map((o) => (o.id === order.id ? order : o)));
  const mark = (id: string, on: boolean) =>
    setSaving((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  /**
   * Cambia el estado de forma optimista: la tarjeta se mueve de inmediato y se revierte si el servidor
   * lo rechaza. Si otro operador lo cambió antes, se muestra lo que hay en la tabla (bloqueo optimista).
   */
  const change = (order: Order, estado: OrderState, envio?: Shipment) => {
    if (order.estado === estado || saving.has(order.id)) return;
    if (estado === "cancelado" && !window.confirm(`¿Cancelar el pedido ${order.id} de ${order.cliente.nombre}?`)) return;
    // Despachar pide transportadora y guía primero.
    if (estado === "enviado" && !envio) return setShipping(order);
    replace({ ...order, estado, ...(envio ? { envio } : {}) });
    mark(order.id, true);
    startTransition(async () => {
      try {
        const res = await changeOrderState(order.id, order.estado, estado, envio);
        if (res.status === "ok") {
          replace(res.order);
          setFlash({ ok: true, text: `${order.id}: ${STATE_LABEL[order.estado]} → ${STATE_LABEL[estado]}.` });
        } else if (res.status === "conflict") {
          replace(res.order);
          setFlash({
            ok: false,
            text: `${order.id} ya fue cambiado a «${STATE_LABEL[res.order.estado]}»${res.order.actualizadoPor ? ` por ${res.order.actualizadoPor}` : ""}. Revisa y vuelve a intentar.`,
          });
        } else if (res.status === "missing") {
          setOrders((all) => all.filter((o) => o.id !== order.id));
          setFlash({ ok: false, text: `${order.id} ya no existe.` });
        } else {
          replace(order);
          setFlash({ ok: false, text: res.error });
        }
      } catch {
        replace(order);
        setFlash({ ok: false, text: `No se pudo guardar el cambio de ${order.id}. Revisa la conexión.` });
      } finally {
        mark(order.id, false);
      }
    });
  };

  const opened = open ? orders.find((o) => o.id === open) : undefined;

  return (
    <OrderActions.Provider value={actions}>
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Vista" className="inline-flex rounded-lg bg-white p-1 shadow-[0_6px_20px_rgba(58,50,45,0.05)] ring-1 ring-ink/[0.06]">
          {(["tablero", "lista"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`rounded-md px-4 py-1.5 text-[13px] font-semibold transition ${view === v ? "bg-ink text-shell" : "text-stone hover:text-ink"}`}
            >
              {v === "tablero" ? "▦ Tablero" : "☰ Lista"}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por número, cliente, celular o ciudad…"
          aria-label="Buscar pedido"
          className="admin-input max-w-sm flex-1"
        />
        {view === "lista" && (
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
        )}
        <div className="ml-auto flex items-center gap-3">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={sync.busy}
            title="Se actualiza solo cada 45 segundos y al volver a esta pestaña"
            className={`t-note rounded-md px-2 py-1 transition hover:bg-white ${sync.failed ? "font-semibold text-red-700" : ""}`}
          >
            {sync.busy
              ? "↻ Actualizando…"
              : sync.failed
                ? "⚠ Sin conexión · reintentar"
                : `↻ Actualizado ${new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", timeStyle: "short" }).format(sync.at)}`}
          </button>
          <button type="button" onClick={() => setCreating(true)} className="cta-primary h-10">
            + Nuevo pedido
          </button>
        </div>
      </div>

      {stale > 0 && (
        <p className="rounded-xl bg-peach px-4 py-3 text-sm text-ink">
          <strong>⏰ {stale} {stale === 1 ? "pedido lleva" : "pedidos llevan"} más de {STALE_HOURS} h por confirmar.</strong>{" "}
          Escríbele al cliente (botón «Escribir al cliente» en el detalle) o muévelo a «Sin respuesta».
        </p>
      )}

      <p role="status" className="min-h-5 text-sm text-stone">
        {flash ? (
          <span className={flash.ok ? "text-olive-deep" : "font-semibold text-red-700"}>
            {flash.ok ? "✓" : "⚠"} {flash.text}
          </span>
        ) : view === "tablero" ? (
          "Arrastra una tarjeta a otra columna para cambiar su estado, o usa «Mover a…» en la tarjeta."
        ) : (
          `${visible.length} pedidos`
        )}
      </p>

      {view === "tablero" ? (
        <Board orders={visible} now={now} saving={saving} fresh={fresh} onMove={change} onOpen={openOrder} />
      ) : (
        <List orders={visible} now={now} saving={saving} fresh={fresh} open={open} onMove={change} onOpen={openOrder} />
      )}

      {cursor && (
        <div className="flex justify-center">
          <button type="button" onClick={() => void loadOlder()} disabled={loadingOlder} className="cta-secondary ring-1 ring-ink/10 disabled:opacity-60">
            {loadingOlder ? "Cargando…" : `Cargar pedidos anteriores (se ven los ${orders.length} más recientes)`}
          </button>
        </div>
      )}

      {creating && <ManualOrder onClose={() => setCreating(false)} onSaved={created} />}
      {editing && (
        <ManualOrder
          key={editing.id}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={(o) => {
            actions.updated(o);
            setEditing(null);
            setFlash({ ok: true, text: `${o.id}: cambios guardados.` });
          }}
        />
      )}
      {shipping && (
        <ShipDialog
          order={shipping}
          onCancel={() => setShipping(null)}
          onConfirm={(envio) => {
            const o = shipping;
            setShipping(null);
            change(o, "enviado", envio);
          }}
        />
      )}

      {view === "tablero" && opened && (
        <DetailPanel order={opened} saving={saving.has(opened.id)} onMove={change} onClose={() => setOpen(null)} />
      )}
    </div>
    </OrderActions.Provider>
  );
}

type MoveProps = {
  now: number;
  saving: Set<string>;
  /** Pedidos que llegaron con el panel abierto y aún no se han abierto. */
  fresh: Set<string>;
  onMove: (o: Order, estado: OrderState) => void;
  onOpen: (id: string | null) => void;
};

/* ───────────────────────────── Tablero ───────────────────────────── */

/** Busca el producto del catálogo de una línea del pedido, para mostrar su foto. */
function useProductLookup() {
  const products = useCatalog();
  return useMemo(() => {
    const map = new Map(products.map((p) => [p.slug, p]));
    return (line: OrderLine) => {
      const product = map.get(line.slug);
      return product ? { product, variant: product.variants.find((v) => v.id === line.varianteId) } : null;
    };
  }, [products]);
}

type Lookup = ReturnType<typeof useProductLookup>;

function Board({ orders, ...props }: { orders: Order[] } & MoveProps) {
  const [over, setOver] = useState<OrderState | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [shown, setShown] = useState<Partial<Record<OrderState, number>>>({});
  const columns = useMemo(() => {
    const c = Object.fromEntries(ORDER_STATES.map((s) => [s, [] as Order[]])) as Record<OrderState, Order[]>;
    for (const o of orders) c[o.estado].push(o);
    // Por confirmar: el más antiguo arriba (es el más urgente). Resto: el más reciente arriba.
    c.nuevo.reverse();
    return c;
  }, [orders]);

  const drop = (estado: OrderState, id: string) => {
    setOver(null);
    setDragging(null);
    const o = orders.find((x) => x.id === id);
    if (o) props.onMove(o, estado);
  };

  return (
    // Sale del ancho del panel para usar toda la pantalla, como un tablero.
    <div className="relative left-1/2 w-screen -translate-x-1/2 overflow-x-auto px-4 pb-6 sm:px-6 lg:px-10">
      <div className="grid auto-cols-[19.5rem] grid-flow-col gap-5">
        {ORDER_STATES.map((estado) => {
          const list = columns[estado];
          const limit = CLOSED.includes(estado) ? (shown[estado] ?? COLUMN_PAGE) : list.length;
          const target = over === estado && dragging !== null;
          return (
            <section
              key={estado}
              aria-label={`${STATE_LABEL[estado]}: ${list.length} pedidos`}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== estado) setOver(estado);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData(DRAG_TYPE);
                if (id) drop(estado, id);
              }}
              className={`flex min-h-[28rem] flex-col rounded-2xl p-3 transition-colors duration-200 ${
                target ? "bg-peach ring-2 ring-bronze/60" : "bg-linen/70"
              }`}
            >
              <header className="flex items-center justify-between px-1 pb-3 pt-1">
                <h2 className="t-section flex items-center gap-2.5 text-[0.8rem] sm:text-[0.8rem]">
                  <span aria-hidden className={`grid size-7 place-items-center rounded-full text-xs normal-case ${STATE_CLASS[estado]}`}>
                    {STATE_ICON[estado]}
                  </span>
                  {STATE_LABEL[estado]}
                </h2>
                <span className="t-price rounded-full bg-white px-2.5 py-0.5 text-xs text-ink/70 shadow-[0_2px_8px_rgba(58,50,45,0.06)]">
                  {list.length}
                </span>
              </header>
              <ul className="flex flex-1 flex-col gap-3">
                {list.slice(0, limit).map((o) => (
                  <Card
                    key={o.id}
                    order={o}
                    dragging={dragging === o.id}
                    onDragStart={() => setDragging(o.id)}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                    {...props}
                  />
                ))}
                {!list.length && (
                  <li className="t-note grid flex-1 place-items-center rounded-xl border-2 border-dashed border-ink/10 px-3 py-10 text-center">
                    {target ? "Suelta aquí" : "Sin pedidos"}
                  </li>
                )}
              </ul>
              {list.length > limit && (
                <button
                  type="button"
                  onClick={() => setShown((s) => ({ ...s, [estado]: limit + COLUMN_PAGE }))}
                  className="mt-3 rounded-md border border-ink/15 bg-white/60 px-3 py-2 text-[12px] font-semibold text-ink transition hover:border-ink/50 hover:bg-white"
                >
                  Mostrar {Math.min(COLUMN_PAGE, list.length - limit)} más · {list.length - limit} ocultos
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Foto de un producto del pedido sobre el tono del perfume, como en la tienda (solo en el detalle). */
function ProductThumb({ line, lookup }: { line: OrderLine; lookup: Lookup }) {
  const found = lookup(line);
  return (
    <div className="flex size-16 shrink-0 overflow-hidden rounded-lg p-2" style={{ background: toneOf(line.slug).bg }}>
      {found ? (
        <ProductImage product={found.product} variant={found.variant} sizes="64px" className="h-full w-full" />
      ) : (
        <span className="t-name m-auto text-lg text-ink/40">{line.nombre.charAt(0)}</span>
      )}
    </div>
  );
}

function Card({
  order: o,
  dragging,
  onDragStart,
  onDragEnd,
  now,
  saving,
  fresh,
  onMove,
  onOpen,
}: {
  order: Order;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
} & MoveProps) {
  const waiting = waitingHours(o, now);
  const late = waiting !== null && waiting >= STALE_HOURS;
  const busy = saving.has(o.id);
  const isFresh = fresh.has(o.id);
  const n = units(o);
  const names = o.items.map((i) => `${i.cantidad > 1 ? `${i.cantidad} × ` : ""}${i.nombre}`).join(" · ");
  return (
    <li
      draggable={!busy}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, o.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={`rounded-xl border bg-white p-4 shadow-[0_6px_20px_rgba(58,50,45,0.05)] transition duration-200 ${
        late ? "border-red-300" : isFresh ? "border-bronze ring-2 ring-bronze/30" : "border-ink/[0.06]"
      } ${dragging ? "rotate-1 opacity-40" : ""} ${
        busy ? "animate-pulse" : "cursor-grab hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(58,50,45,0.10)] active:cursor-grabbing"
      }`}
    >
      <button type="button" onClick={() => onOpen(o.id)} className="block w-full text-left" aria-label={`Ver pedido ${o.id} de ${o.cliente.nombre}`}>
        <div className="flex items-start justify-between gap-2">
          <p className="t-kicker">
            {o.id}
            {isFresh && <span className="ml-2 rounded-full bg-bronze px-2 py-0.5 text-[10px] tracking-normal text-white normal-case">🔔 Recién llegado</span>}
            {o.origen === "manual" && <span className="ml-2 tracking-normal normal-case text-stone">· registrado a mano</span>}
          </p>
          {waiting !== null ? (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                late ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-peach text-ink"
              }`}
            >
              {late ? "⏰ " : "● "}
              {waitingText(waiting)}
            </span>
          ) : (
            <span className="t-note">{dateFmt.format(new Date(o.actualizado ?? o.creado))}</span>
          )}
        </div>
        <p className="t-name mt-1.5 line-clamp-1 text-[17px]">{o.cliente.nombre}</p>
        <p className="t-note mt-0.5">
          {o.cliente.ciudad}, {o.cliente.departamento}
        </p>

        <p className="mt-3 line-clamp-2 text-[13px] font-medium leading-snug text-ink/75">{names}</p>

        <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-ink/[0.06] pt-3">
          <p className="t-price text-base text-ink">{formatPrice(o.subtotal)}</p>
          <p className="t-note">
            {n} {n === 1 ? "unidad" : "unidades"} · {o.pago === "contraentrega" ? "Contra entrega" : o.pago}
          </p>
        </div>
      </button>

      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <label className="sr-only" htmlFor={`mover-${o.id}`}>
          Mover {o.id} a
        </label>
        <StateSelect
          id={`mover-${o.id}`}
          order={o}
          disabled={busy}
          onMove={onMove}
          className="h-9 w-full rounded-md border border-ink/15 bg-white px-2 text-[12px] font-semibold text-ink transition hover:border-ink/50 disabled:opacity-60"
        />
        {o.cliente.celular && (
        <a
          href={customerLink(o)}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          aria-label={`Escribir por WhatsApp a ${o.cliente.nombre}`}
          title="Escribir al cliente"
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-ink px-3 text-[12px] font-semibold text-shell transition hover:bg-[#52463f]"
        >
          <WhatsAppIcon className="h-3.5 w-3.5" /> Escribir
        </a>
        )}
      </div>
      {busy && <p className="t-note mt-2">Guardando…</p>}
    </li>
  );
}

/** Panel lateral con el detalle del pedido (vista tablero). */
function DetailPanel({
  order,
  saving,
  onMove,
  onClose,
}: {
  order: Order;
  saving: boolean;
  onMove: MoveProps["onMove"];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Pedido ${order.id}`}
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-xl overflow-y-auto bg-shell p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="t-kicker">{order.id}</p>
            <h2 className="t-display mt-2 text-3xl">{order.cliente.nombre}</h2>
            <p className="t-note mt-1">Pedido del {dateFmt.format(new Date(order.creado))}</p>
          </div>
          <button type="button" onClick={onClose} autoFocus className="cta-secondary h-10 ring-1 ring-ink/10" aria-label="Cerrar detalle">
            ✕ Cerrar
          </button>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <StateBadge estado={order.estado} />
          <label className="t-note flex items-center gap-2">
            Mover a
            <StateSelect
              order={order}
              disabled={saving}
              onMove={onMove}
              className="h-9 rounded-md border border-ink/15 bg-white px-2 text-[12px] font-semibold text-ink"
            />
          </label>
        </div>
        <Detail order={order} />
      </aside>
    </div>
  );
}

/* ───────────────────────────── Lista ───────────────────────────── */

function List({ orders, now, saving, fresh, open, onMove, onOpen }: { orders: Order[]; open: string | null } & MoveProps) {
  return (
    <ul className="divide-y divide-sand overflow-hidden rounded-2xl border border-sand bg-cream/70">
      {orders.map((o) => {
        const expanded = open === o.id;
        const n = units(o);
        const waiting = waitingHours(o, now);
        const late = waiting !== null && waiting >= STALE_HOURS;
        return (
          <li key={o.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                onClick={() => onOpen(expanded ? null : o.id)}
                aria-expanded={expanded}
                className="min-w-0 flex-1 text-left"
              >
                <p className="truncate font-medium text-ink">
                  {fresh.has(o.id) && <span className="mr-1.5 rounded-full bg-bronze px-2 py-0.5 text-[10px] font-semibold text-white">🔔 Nuevo</span>}
                  <span className="font-mono text-sm">{o.id}</span> · {o.cliente.nombre}
                </p>
                <p className="truncate text-sm text-stone">
                  {dateFmt.format(new Date(o.creado))} · {o.cliente.ciudad} · {n} {n === 1 ? "unidad" : "unidades"}
                  {waiting !== null && (
                    <span className={late ? "font-semibold text-red-700" : ""}>
                      {" "}
                      · {late ? "⏰ " : ""}por confirmar {waitingText(waiting)}
                    </span>
                  )}
                </p>
              </button>
              <p className="w-28 text-right text-sm text-oak">{formatPrice(o.subtotal)}</p>
              <StateBadge estado={o.estado} />
              <StateSelect order={o} disabled={saving.has(o.id)} onMove={onMove} className="admin-input w-36" />
            </div>
            {expanded && <Detail order={o} />}
          </li>
        );
      })}
      {!orders.length && <li className="px-4 py-6 text-center text-stone">Sin pedidos.</li>}
    </ul>
  );
}

/* ───────────────────────────── Piezas comunes ───────────────────────────── */

function StateBadge({ estado }: { estado: OrderState }) {
  return (
    <span className={`w-28 rounded-full px-2 py-1 text-center text-xs font-semibold ${STATE_CLASS[estado]}`}>
      <span aria-hidden>{STATE_ICON[estado]}</span> {STATE_LABEL[estado]}
    </span>
  );
}

function StateSelect({
  id,
  order,
  disabled,
  onMove,
  className,
}: {
  id?: string;
  order: Order;
  disabled: boolean;
  onMove: MoveProps["onMove"];
  className: string;
}) {
  return (
    <select
      id={id}
      value={order.estado}
      disabled={disabled}
      onChange={(e) => onMove(order, e.target.value as OrderState)}
      aria-label={`Cambiar estado de ${order.id}`}
      className={className}
    >
      {ORDER_STATES.map((s) => (
        <option key={s} value={s}>
          {STATE_ICON[s]} {STATE_LABEL[s]}
        </option>
      ))}
    </select>
  );
}

/** Acciones del detalle que cambian el pedido en el tablero (sin pasar props por cada componente). */
const OrderActions = createContext<{ updated: (o: Order) => void; edit: (o: Order) => void; reload: () => void } | null>(null);

function Detail({ order: o }: { order: Order }) {
  const lookup = useProductLookup();
  const actions = useContext(OrderActions);
  const editable = EDITABLE_STATES.includes(o.estado) && !o.anonimizado;
  return (
    <div className="mt-6 grid gap-6 rounded-xl border border-ink/[0.06] bg-white p-5 text-sm shadow-[0_6px_20px_rgba(58,50,45,0.05)] sm:grid-cols-2">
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
        {o.envio && (
          <p className="mt-2 rounded-lg bg-linen px-3 py-2 text-ink">
            <span aria-hidden>➜</span> <strong>{o.envio.transportadora}</strong>
            {o.envio.guia ? ` · Guía ${o.envio.guia}` : ""}
          </p>
        )}
      </div>
      <div>
        <p className="eyebrow text-[0.62rem] text-stone">Productos</p>
        <ul className="mt-2 space-y-2.5">
          {o.items.map((i) => (
            <li key={`${i.slug}-${i.varianteId}`} className="flex items-center gap-3">
              <ProductThumb line={i} lookup={lookup} />
              <span className="min-w-0 flex-1">
                <span className="t-name block text-[13px]">{i.nombre}</span>
                <span className="t-note">
                  {i.cantidad} × {i.variante}
                </span>
              </span>
              <span className="t-price text-ink/75">{formatPrice(i.total)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between border-t border-sand pt-2 font-semibold text-ink">
          <span>Subtotal</span>
          <span>{formatPrice(o.subtotal)}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        {o.cliente.celular && (
        <a
          href={customerLink(o)}
          target="_blank"
          rel="noopener noreferrer"
          className="cta-primary inline-flex h-10 items-center gap-2"
          title={`Abre WhatsApp con un mensaje para «${STATE_LABEL[o.estado]}» que puedes editar antes de enviar`}
        >
          <WhatsAppIcon className="h-4 w-4" /> Escribir al cliente
        </a>
        )}
        {editable && actions && (
          <button type="button" onClick={() => actions.edit(o)} className="cta-secondary h-10 ring-1 ring-ink/10">
            ✎ Editar pedido
          </button>
        )}
        <a
          href={`/admin/pedidos/${o.id}/imprimir`}
          target="_blank"
          rel="noopener noreferrer"
          className="cta-secondary h-10 ring-1 ring-ink/10"
        >
          🖨 Hoja de empaque
        </a>
      </div>
      {!o.anonimizado && <Notes order={o} />}
      <History order={o} />
      {o.anonimizado ? (
        <p className="t-note sm:col-span-2">Los datos personales de este pedido se borraron el {dateFmt.format(new Date(o.anonimizado))}.</p>
      ) : (
        <EraseCustomer order={o} />
      )}
    </div>
  );
}

/** Borrar los datos del cliente cuando lo pide (Ley 1581). Pide escribir BORRAR para confirmar. */
function EraseCustomer({ order }: { order: Order }) {
  const actions = useContext(OrderActions);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const erase = () => {
    const typed = window.prompt(
      `Se borrarán nombre, celular, dirección y notas de TODOS los pedidos del celular ${order.cliente.celular}. ` +
        "Se conservan productos y totales. No se puede deshacer.\n\nEscribe BORRAR para confirmar:",
    );
    if (typed?.trim().toUpperCase() !== "BORRAR") return;
    start(async () => {
      const res = await eraseCustomer(order.id);
      setResult(res.ok ? { ok: true, text: `Datos borrados en ${res.orders} ${res.orders === 1 ? "pedido" : "pedidos"}.` } : { ok: false, text: res.error });
      if (res.ok) actions?.reload();
    });
  };
  return (
    <details className="t-note sm:col-span-2">
      <summary className="cursor-pointer">Privacidad del cliente</summary>
      <p className="mt-2">
        Si el cliente pide que borren sus datos, este botón los quita de todos sus pedidos (Ley 1581 de protección de datos).
      </p>
      <button
        type="button"
        onClick={erase}
        disabled={pending}
        className="mt-2 rounded-md px-3 py-2 text-[12px] font-semibold text-red-700 ring-1 ring-red-200 transition hover:bg-red-50 disabled:opacity-50"
      >
        {pending ? "Borrando…" : "Borrar datos de este cliente"}
      </button>
      {result && <span className={`ml-3 ${result.ok ? "text-olive-deep" : "font-semibold text-red-700"}`}>{result.ok ? "✓" : "⚠"} {result.text}</span>}
    </details>
  );
}

/** Notas internas: solo las ve el equipo, nunca el cliente. */
function Notes({ order }: { order: Order }) {
  const actions = useContext(OrderActions);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const res = await addNote(order.id, text);
      if (res.ok) {
        setText("");
        setError("");
        actions?.updated(res.order);
      } else setError(res.error);
    });
  return (
    <div className="sm:col-span-2">
      <label htmlFor={`nota-${order.id}`} className="eyebrow text-[0.62rem] text-stone">
        Nota interna (no la ve el cliente)
      </label>
      <div className="mt-2 flex gap-2">
        <textarea
          id={`nota-${order.id}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="Ej.: llamar después de las 5 · pidió cambiar a 100 ml"
          className="admin-input h-auto flex-1 py-2"
        />
        <button
          type="button"
          onClick={save}
          disabled={pending || !text.trim()}
          className="self-end rounded-md bg-ink px-3 py-2 text-[12px] font-semibold text-shell transition hover:bg-[#52463f] disabled:opacity-50"
        >
          {pending ? "Guardando…" : "Agregar nota"}
        </button>
      </div>
      {error && <p className="mt-1 text-xs font-semibold text-red-700">⚠ {error}</p>}
    </div>
  );
}

type TimelineItem =
  | { kind: "estado"; estado: OrderState; por: string; en: string }
  | { kind: "nota" | "edicion"; texto: string; por: string; en: string };

/** Línea de tiempo: cambios de estado, notas y ediciones, del más reciente al más antiguo. */
function History({ order }: { order: Order }) {
  // Pedidos guardados antes del historial: se reconstruye lo que se sabe (creación y último cambio).
  const states: StateEvent[] = order.historial?.length
    ? order.historial
    : [
        { estado: "nuevo", por: "cliente", en: order.creado },
        ...(order.actualizado && order.estado !== "nuevo"
          ? [{ estado: order.estado, por: order.actualizadoPor ?? "—", en: order.actualizado }]
          : []),
      ];
  const items: TimelineItem[] = [
    ...states.map((e) => ({ kind: "estado" as const, ...e })),
    ...(order.bitacora ?? []).map((b) => ({ kind: b.tipo, texto: b.texto, por: b.por, en: b.en })),
  ].sort((a, b) => b.en.localeCompare(a.en));
  const who = (e: TimelineItem, i: number) =>
    e.por === "cliente"
      ? "pedido del cliente"
      : e.kind === "estado" && e.estado === "nuevo" && i === items.length - 1
        ? `registrado por ${e.por}`
        : `por ${e.por}`;
  return (
    <div className="sm:col-span-2">
      <p className="eyebrow text-[0.62rem] text-stone">Seguimiento</p>
      <ol className="mt-2 space-y-2.5 border-l-2 border-sand pl-4">
        {items.map((e, i) => (
          <li key={`${e.en}-${i}`} className="relative">
            <span
              aria-hidden
              className={`absolute -left-[1.4rem] top-1 size-2.5 rounded-full ${i === 0 ? "bg-bronze" : "bg-sand"}`}
            />
            {e.kind === "estado" ? (
              <p className="text-ink">
                <span aria-hidden>{STATE_ICON[e.estado]}</span> <strong>{STATE_LABEL[e.estado]}</strong>
                <span className="text-stone">
                  {" "}
                  · {dateFmt.format(new Date(e.en))} · {who(e, i)}
                </span>
              </p>
            ) : (
              <div>
                <p className="text-ink">
                  <span aria-hidden>{e.kind === "nota" ? "✎" : "↺"}</span>{" "}
                  <strong>{e.kind === "nota" ? "Nota" : "Pedido editado"}</strong>
                  <span className="text-stone">
                    {" "}
                    · {dateFmt.format(new Date(e.en))} · por {e.por}
                  </span>
                </p>
                <p className={`mt-0.5 whitespace-pre-wrap ${e.kind === "nota" ? "rounded-lg bg-honey px-3 py-1.5 text-ink" : "text-stone"}`}>
                  {e.texto}
                </p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Al mover a "Enviado": transportadora y guía, para el mensaje al cliente y el registro. */
function ShipDialog({
  order,
  onCancel,
  onConfirm,
}: {
  order: Order;
  onCancel: () => void;
  onConfirm: (envio: Shipment) => void;
}) {
  const [transportadora, setTransportadora] = useState<string>(order.envio?.transportadora ?? CARRIERS[0]);
  const [guia, setGuia] = useState(order.envio?.guia ?? "");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const needsGuide = transportadora !== "Mensajero propio";
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/40 p-4 backdrop-blur-[2px]" onClick={onCancel}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={`Despachar ${order.id}`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm({ transportadora, guia: guia.trim() });
        }}
        className="w-full max-w-md rounded-2xl bg-shell p-6 shadow-2xl"
      >
        <p className="t-kicker">{order.id}</p>
        <h2 className="t-display mt-2 text-2xl">Marcar como enviado</h2>
        <p className="t-note mt-1">Se incluye en el mensaje de WhatsApp para {order.cliente.nombre.split(" ")[0]}.</p>
        <label className="mt-5 block">
          <span className="t-note font-semibold text-ink">Transportadora</span>
          <select value={transportadora} onChange={(e) => setTransportadora(e.target.value)} className="admin-input mt-1" autoFocus>
            {CARRIERS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="mt-4 block">
          <span className="t-note font-semibold text-ink">
            {transportadora === "Otra" ? "Transportadora y número de guía" : needsGuide ? "Número de guía" : "Nota (opcional)"}
          </span>
          <input value={guia} onChange={(e) => setGuia(e.target.value)} maxLength={60} className="admin-input mt-1" />
          {needsGuide && !guia.trim() && <span className="t-note mt-1 block">Puedes dejarlo vacío y agregarlo después en una nota.</span>}
        </label>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="cta-secondary h-10 ring-1 ring-ink/10">
            Cancelar
          </button>
          <button type="submit" className="cta-primary h-10">
            ➜ Marcar enviado
          </button>
        </div>
      </form>
    </div>
  );
}
