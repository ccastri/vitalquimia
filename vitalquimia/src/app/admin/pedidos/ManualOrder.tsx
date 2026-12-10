"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useCatalog } from "@/components/CatalogProvider";
import { deliveryErrors, type Delivery, type Order } from "@/lib/orders-shared";
import { retailPrice, type Product } from "@/lib/products";
import { formatPrice, paymentMethods } from "@/lib/site";
import { createManualOrder, editOrder } from "../actions";

type Line = { slug: string; variantId: string; qty: number };

const EMPTY: Delivery = { nombre: "", celular: "", departamento: "", ciudad: "", direccion: "", barrio: "", notas: "" };

const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Panel para registrar un pedido que llegó por WhatsApp, llamada o redes, o para editar uno existente
 * (`editing`). Usa los precios del catálogo (el servidor los vuelve a calcular). Uno nuevo queda en
 * "Por confirmar", registrado por el operador; una edición queda resumida en la bitácora del pedido.
 */
export function ManualOrder({
  editing,
  onClose,
  onSaved,
}: {
  editing?: Order;
  onClose: () => void;
  onSaved: (o: Order) => void;
}) {
  const products = useCatalog();
  const [cliente, setCliente] = useState<Delivery>(() => (editing ? { ...EMPTY, ...editing.cliente } : EMPTY));
  const [pago, setPago] = useState<string>(() => editing?.pago ?? paymentMethods.find((m) => m.enabled)?.id ?? "");
  const [lines, setLines] = useState<Line[]>(() =>
    editing ? editing.items.map((i) => ({ slug: i.slug, variantId: i.varianteId, qty: i.cantidad })) : [],
  );
  const [search, setSearch] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof Delivery, string>>>({});
  const [formError, setFormError] = useState("");
  const [pending, start] = useTransition();
  // Un intento por formulario: un doble clic no crea dos pedidos.
  const [intento] = useState(() => crypto.randomUUID());
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const bySlug = useMemo(() => new Map(products.map((p) => [p.slug, p])), [products]);

  const matches = useMemo(() => {
    const q = normalize(search.trim());
    if (q.length < 2) return [];
    return products.filter((p) => normalize(`${p.name} ${p.house}`).includes(q)).slice(0, 8);
  }, [products, search]);

  const priced = lines.map((l) => {
    const product = bySlug.get(l.slug);
    const variant = product?.variants.find((v) => v.id === l.variantId);
    return { ...l, product, variant, total: variant ? retailPrice(variant) * l.qty : 0 };
  });
  const subtotal = priced.reduce((n, l) => n + l.total, 0);

  const add = (p: Product) => {
    const v = p.variants.find((x) => !x.soldOut);
    if (!v) return;
    setLines((all) =>
      all.some((l) => l.slug === p.slug && l.variantId === v.id)
        ? all.map((l) => (l.slug === p.slug && l.variantId === v.id ? { ...l, qty: Math.min(99, l.qty + 1) } : l))
        : [...all, { slug: p.slug, variantId: v.id, qty: 1 }],
    );
    setSearch("");
  };
  const update = (i: number, patch: Partial<Line>) => setLines((all) => all.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const remove = (i: number) => setLines((all) => all.filter((_, j) => j !== i));

  const set = (key: keyof Delivery) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setCliente((c) => ({ ...c, [key]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = deliveryErrors(cliente);
    setErrors(errs);
    if (Object.keys(errs).length) return setFormError("Revisa los datos de entrega.");
    if (!lines.length) return setFormError("Agrega al menos un producto.");
    setFormError("");
    start(async () => {
      if (!editing) {
        const res = await createManualOrder({ cliente, pago, lineas: lines, intento });
        if (res.ok) onSaved(res.order);
        else setFormError(res.error);
        return;
      }
      const res = await editOrder(editing.id, editing.version ?? 0, { cliente, pago, lineas: lines });
      if (res.status === "ok") onSaved(res.order);
      else if (res.status === "conflict")
        setFormError(
          `${res.order.actualizadoPor ?? "Otro operador"} cambió este pedido mientras lo editabas. Cierra y vuelve a abrirlo para ver lo último.`,
        );
      else if (res.status === "locked") setFormError("El pedido ya fue despachado o cerrado: ya no se puede editar.");
      else if (res.status === "missing") setFormError("El pedido ya no existe.");
      else setFormError(res.error);
    });
  };

  const field = (key: keyof Delivery, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="t-note font-semibold text-ink">{label}</span>
      <input
        {...props}
        ref={key === "nombre" ? first : undefined}
        value={cliente[key]}
        onChange={set(key)}
        aria-invalid={Boolean(errors[key])}
        className="admin-input mt-1"
      />
      {errors[key] && <span className="mt-1 block text-xs font-semibold text-red-700">⚠ {errors[key]}</span>}
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={editing ? `Editar pedido ${editing.id}` : "Registrar pedido"}
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-2xl overflow-y-auto bg-shell p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="t-kicker">{editing ? editing.id : "Pedido por WhatsApp, llamada o redes"}</p>
            <h2 className="t-display mt-2 text-3xl">{editing ? "Editar pedido" : "Registrar pedido"}</h2>
            <p className="t-note mt-1">
              {editing
                ? "Los precios se toman del catálogo actual. El cambio queda resumido en el seguimiento del pedido."
                : "Queda en «Por confirmar» con un número nuevo, igual que los de la tienda."}
            </p>
          </div>
          <button type="button" onClick={onClose} className="cta-secondary h-10 ring-1 ring-ink/10">
            ✕ Cerrar
          </button>
        </div>

        <form onSubmit={submit} noValidate className="mt-6 space-y-6">
          <section className="rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
            <h3 className="t-section text-[0.8rem] sm:text-[0.8rem]">Productos</h3>
            <div className="relative mt-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Busca por nombre o casa…"
                aria-label="Buscar producto"
                className="admin-input"
              />
              {matches.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-xl border border-ink/10 bg-white p-1 shadow-xl">
                  {matches.map((p) => (
                    <li key={p.slug}>
                      <button
                        type="button"
                        onClick={() => add(p)}
                        disabled={p.variants.every((v) => v.soldOut)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-linen disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>
                          <span className="t-kicker block">{p.house}</span>
                          <span className="t-name text-sm">{p.name}</span>
                        </span>
                        <span className="t-note">
                          {p.variants.every((v) => v.soldOut)
                            ? "Agotado"
                            : p.variants.length > 1
                              ? `${p.variants.length} presentaciones`
                              : formatPrice(retailPrice(p.variants[0]))}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {priced.length ? (
              <ul className="mt-4 divide-y divide-ink/[0.06]">
                {priced.map((l, i) => (
                  <li key={`${l.slug}-${i}`} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="t-name block text-sm">{l.product?.name ?? l.slug}</span>
                      {l.product && l.product.variants.length > 1 ? (
                        <select
                          value={l.variantId}
                          onChange={(e) => update(i, { variantId: e.target.value })}
                          aria-label={`Presentación de ${l.product.name}`}
                          className="mt-1 h-8 rounded-md border border-ink/15 bg-white px-2 text-[12px] font-semibold text-ink"
                        >
                          {l.product.variants.map((v) => (
                            <option key={v.id} value={v.id} disabled={v.soldOut && v.id !== l.variantId}>
                              {v.label} · {formatPrice(retailPrice(v))}
                              {v.soldOut ? " · agotado" : ""}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="t-note">{l.variant?.label}</span>
                      )}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={l.qty}
                      onChange={(e) => update(i, { qty: Math.max(1, Math.min(99, Math.floor(Number(e.target.value)) || 1)) })}
                      aria-label={`Cantidad de ${l.product?.name ?? l.slug}`}
                      className="h-9 w-16 rounded-md border border-ink/15 bg-white px-2 text-center text-sm"
                    />
                    <span className="t-price w-24 text-right text-sm">{formatPrice(l.total)}</span>
                    <button
                      type="button"
                      onClick={() => remove(i)}
                      aria-label={`Quitar ${l.product?.name ?? l.slug}`}
                      className="rounded-md px-2 py-1 text-xs font-semibold text-stone hover:bg-linen hover:text-ink"
                    >
                      ✕ Quitar
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="t-note mt-3">Aún no hay productos. Escribe al menos 2 letras para buscar.</p>
            )}
            <p className="mt-3 flex justify-between border-t border-ink/[0.06] pt-3">
              <span className="t-name text-sm">Subtotal</span>
              <span className="t-price">{formatPrice(subtotal)}</span>
            </p>
          </section>

          <section className="rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]">
            <h3 className="t-section text-[0.8rem] sm:text-[0.8rem]">Entrega</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {field("nombre", "Nombre y apellido", { autoComplete: "off" }, true)}
              {field("celular", "Celular (WhatsApp)", { inputMode: "tel" })}
              {field("departamento", "Departamento")}
              {field("ciudad", "Ciudad o municipio")}
              {field("barrio", "Barrio (opcional)")}
              {field("direccion", "Dirección", {}, true)}
              <label className="block sm:col-span-2">
                <span className="t-note font-semibold text-ink">Indicaciones para la entrega (opcional)</span>
                <textarea value={cliente.notas} onChange={set("notas")} rows={2} className="admin-input mt-1 h-auto py-2" />
              </label>
              <label className="block">
                <span className="t-note font-semibold text-ink">Forma de pago</span>
                <select value={pago} onChange={(e) => setPago(e.target.value)} className="admin-input mt-1">
                  {paymentMethods
                    .filter((m) => m.enabled)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={pending} className="cta-primary disabled:opacity-60">
              {pending ? "Guardando…" : editing ? "Guardar cambios" : "Registrar pedido"}
            </button>
            {formError && (
              <span role="alert" className="text-sm font-semibold text-red-700">
                ⚠ {formError}
              </span>
            )}
          </div>
        </form>
      </aside>
    </div>
  );
}
