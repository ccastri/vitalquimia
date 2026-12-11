"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { cloneElement, useEffect, useRef, useState } from "react";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { CartLines } from "@/components/cart/CartLines";
import { useCart } from "@/components/cart/CartProvider";
import { checkoutEventId, identify, toItem, track } from "@/lib/analytics";
import { deliveryErrors, normalizePhone, type Delivery } from "@/lib/orders-shared";
import { formatPrice, paymentMethods, site, whatsappLink, type PaymentMethodId } from "@/lib/site";
import { inquiryMessage, orderMessage, type OrderSummary } from "@/lib/whatsapp-messages";
import { placeOrder } from "./actions";
import { CONFIRMATION_KEY } from "./confirmacion/Confirmation";

const EMPTY: Delivery = { nombre: "", celular: "", departamento: "", ciudad: "", direccion: "", barrio: "", notas: "" };
const STORAGE_KEY = "vitalquimia-entrega-v1";

/**
 * Cierre de compra: datos de entrega + forma de pago. Dos intenciones separadas:
 * - "Hacer pedido": guarda el pedido (VQ-…, "Por confirmar" en /admin/pedidos), vacía la bolsa y
 *   lleva a /carrito/confirmacion. La tienda le escribe al cliente por WhatsApp para confirmar.
 * - "¿Dudas? Pregúntanos": abre WhatsApp con lo que está mirando; no guarda nada.
 * Si el pedido no se puede guardar (tabla sin configurar o error), sigue por WhatsApp con el pedido
 * completo para no perder la venta.
 */
export function Checkout() {
  const router = useRouter();
  const { lines, subtotal, clear } = useCart();
  const [data, setData] = useState<Delivery>(EMPTY);
  const [method, setMethod] = useState<PaymentMethodId>("contraentrega");
  const [errors, setErrors] = useState<Partial<Record<keyof Delivery, string>>>({});
  const [sentByWhatsApp, setSentByWhatsApp] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Un UUID por contenido del pedido: reenviar lo mismo (doble clic, reintento) no lo duplica;
  // cambiar productos, datos o pago crea un pedido nuevo.
  const attempt = useRef<{ sig: string; id: string } | null>(null);
  const shippingFree = subtotal >= site.freeShippingFrom;
  const missing = site.freeShippingFrom - subtotal;

  // Recuerda los datos de entrega en este dispositivo para la próxima compra.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lectura única de localStorage al montar
      if (saved) setData({ ...EMPTY, ...(JSON.parse(saved) as Partial<Delivery>) });
    } catch {}
  }, []);

  const set = (key: keyof Delivery) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setData((d) => ({ ...d, [key]: e.target.value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };

  const validate = () => {
    const next = deliveryErrors(data);
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setFormError(null);
    if (!validate()) {
      document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }
    const phone = normalizePhone(data.celular)!;
    const pay = paymentMethods.find((m) => m.id === method)!;

    const lineas = lines.map((l) => ({ slug: l.slug, variantId: l.variantId, qty: l.qty }));
    const sig = JSON.stringify([data, method, lineas]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, id: crypto.randomUUID() };

    const summary: OrderSummary = {
      id: null,
      lines: lines.map((l) => ({ qty: l.qty, name: l.product.name, variant: l.variant.label, total: l.total })),
      subtotal,
      envioGratis: shippingFree,
      pago: pay.label,
      cliente: {
        nombre: data.nombre.trim(),
        celular: phone,
        ciudad: data.ciudad.trim(),
        departamento: data.departamento.trim(),
        direccion: data.direccion.trim(),
        barrio: data.barrio.trim(),
        notas: data.notas.trim(),
      },
    };

    setSending(true);
    let orderId: string | null = null;
    try {
      const res = await placeOrder({ cliente: data, pago: method, lineas, intento: attempt.current.id });
      if (res.status === "invalid") {
        setFormError(res.error);
        setSending(false);
        return;
      }
      if (res.status === "ok") orderId = res.id;
    } catch {
      // Sin conexión con el servidor: seguimos por WhatsApp.
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {}
    const items = lines.map((l) => toItem(l.product, l.variant, l.qty));
    track("add_shipping_info", { value: subtotal, items });
    track("add_payment_info", { value: subtotal, payment_type: pay.id, items });
    identify({ celular: phone, nombre: data.nombre, ciudad: data.ciudad, departamento: data.departamento });
    track("begin_checkout", {
      value: subtotal,
      payment_type: pay.id,
      items,
      ...(orderId ? { order_id: orderId, event_id: checkoutEventId(orderId) } : {}),
    });

    if (orderId) {
      // Pedido registrado: pantalla de confirmación (los datos viajan en esta pestaña, no por la URL).
      try {
        sessionStorage.setItem(CONFIRMATION_KEY, JSON.stringify({ ...summary, id: orderId }));
      } catch {}
      setPlaced(true);
      clear();
      router.push("/carrito/confirmacion");
      return;
    }

    // No se pudo registrar: el pedido completo va por WhatsApp para no perder la venta.
    setSending(false);
    const url = whatsappLink(orderMessage(summary));
    const win = window.open(url, "_blank", "noopener");
    if (!win) window.location.href = url;
    setSentByWhatsApp(true);
  };

  const ask = () =>
    whatsappLink(inquiryMessage(lines.map((l) => ({ qty: l.qty, name: l.product.name, variant: l.variant.label }))));

  // Entre vaciar la bolsa y llegar a la confirmación no mostramos "Tu bolsa está vacía".
  if (placed) return <p className="py-24 text-center text-stone">Pedido registrado. Abriendo tu confirmación…</p>;

  if (lines.length === 0) {
    return (
      <div className="py-24 text-center">
        <p className="t-name text-lg">Tu bolsa está vacía</p>
        <Link href="/tienda" className="cta-primary mt-6">
          Ver la tienda
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-12 lg:gap-12">
      <div className="space-y-8 lg:col-span-7">
        <section aria-labelledby="t-productos">
          <h2 id="t-productos" className="t-section">
            1 · Tus productos
          </h2>
          <div className="mt-4">
            <CartLines />
          </div>
        </section>

        <form id="checkout" onSubmit={submit} noValidate aria-labelledby="t-entrega" className="space-y-8">
          <section>
            <h2 id="t-entrega" className="t-section">
              2 · Datos de entrega
            </h2>
            <div className="mt-4 grid gap-4 rounded-xl bg-white p-4 ring-1 ring-ink/10 sm:grid-cols-2 sm:p-6">
              <Field label="Nombre y apellido" error={errors.nombre} className="sm:col-span-2">
                <input value={data.nombre} onChange={set("nombre")} autoComplete="name" name="nombre" />
              </Field>
              <Field label="Celular (WhatsApp)" error={errors.celular}>
                <input value={data.celular} onChange={set("celular")} autoComplete="tel-national" inputMode="tel" name="celular" placeholder="300 123 4567" />
              </Field>
              <Field label="Departamento" error={errors.departamento}>
                <input value={data.departamento} onChange={set("departamento")} autoComplete="address-level1" name="departamento" />
              </Field>
              <Field label="Ciudad o municipio" error={errors.ciudad}>
                <input value={data.ciudad} onChange={set("ciudad")} autoComplete="address-level2" name="ciudad" />
              </Field>
              <Field label="Barrio (opcional)">
                <input value={data.barrio} onChange={set("barrio")} name="barrio" />
              </Field>
              <Field label="Dirección" error={errors.direccion} className="sm:col-span-2">
                <input value={data.direccion} onChange={set("direccion")} autoComplete="street-address" name="direccion" placeholder="Calle 10 # 20-30, apto 401" />
              </Field>
              <Field label="Indicaciones para la entrega (opcional)" className="sm:col-span-2">
                <textarea value={data.notas} onChange={set("notas")} name="notas" rows={2} placeholder="Torre, portería, horario…" />
              </Field>
            </div>
          </section>

          <fieldset>
            <legend className="t-section">3 · Forma de pago</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {paymentMethods.map((m) => {
                const active = method === m.id;
                return (
                  <label
                    key={m.id}
                    className={`relative flex gap-3 rounded-xl p-4 ring-1 transition ${
                      !m.enabled
                        ? "cursor-not-allowed bg-white/60 opacity-60 ring-ink/10"
                        : active
                          ? "cursor-pointer bg-white ring-2 ring-ink"
                          : "cursor-pointer bg-white ring-ink/15 hover:ring-ink/40"
                    }`}
                  >
                    <input
                      type="radio"
                      name="pago"
                      value={m.id}
                      checked={active}
                      disabled={!m.enabled}
                      onChange={() => setMethod(m.id)}
                      className="mt-1 h-4 w-4 accent-[#3a322d]"
                    />
                    <span>
                      <span className="t-name block text-[15px]">{m.label}</span>
                      <span className="t-note mt-0.5 block">{m.detail}</span>
                    </span>
                    {!m.enabled ? (
                      <span className="absolute right-3 top-3 rounded-full bg-peach px-2 py-0.5 text-[10px] font-semibold text-ink">Próximamente</span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </form>
      </div>

      <aside className="h-fit rounded-2xl bg-[#F5E6DA] p-6 sm:p-8 lg:sticky lg:top-24 lg:col-span-5">
        <h2 className="t-section">Resumen</h2>
        <dl className="mt-5 space-y-2.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-stone">Subtotal</dt>
            <dd className="t-price text-ink">{formatPrice(subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-stone">Envío</dt>
            <dd className="t-price text-ink">{shippingFree ? "Gratis" : "Por confirmar"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-stone">Forma de pago</dt>
            <dd className="font-semibold text-ink">{paymentMethods.find((m) => m.id === method)?.label}</dd>
          </div>
        </dl>
        {!shippingFree ? (
          <p className="t-note mt-3">
            Te faltan <strong className="text-ink">{formatPrice(missing)}</strong> para el envío gratis.
          </p>
        ) : null}
        <div className="mt-5 flex items-baseline justify-between border-t border-ink/10 pt-5">
          <span className="t-kicker">Total</span>
          <span className="t-price text-2xl text-ink">{formatPrice(subtotal)}</span>
        </div>

        <button
          type="submit"
          form="checkout"
          disabled={sending}
          aria-busy={sending}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-ink text-sm font-semibold text-shell transition hover:bg-[#52463f] disabled:cursor-wait disabled:opacity-70"
        >
          {sending ? "Registrando tu pedido…" : "Hacer pedido"}
        </button>
        {formError ? (
          <p role="alert" className="mt-3 rounded-lg bg-white px-3 py-2.5 text-center text-xs font-semibold text-red-700">
            ⚠ {formError}
          </p>
        ) : sentByWhatsApp ? (
          <p role="status" className="mt-3 rounded-lg bg-white px-3 py-2.5 text-center text-xs font-semibold text-ink">
            Abrimos WhatsApp con tu pedido. Envía el mensaje y te confirmamos disponibilidad y envío.
          </p>
        ) : (
          <p className="t-note mt-3 text-center">
            No pagas nada ahora. Te escribimos por WhatsApp para confirmar disponibilidad y envío antes de despachar.
            {method === "contraentrega" ? " Pagas al recibir." : ""}
          </p>
        )}

        <div className="mt-5 border-t border-ink/10 pt-4 text-center">
          <a
            href={ask()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("generate_lead", { method: "whatsapp_dudas_checkout", value: subtotal })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
          >
            <WhatsAppIcon className="h-4 w-4" /> ¿Dudas antes de pedir? Pregúntanos por WhatsApp
          </a>
          <p className="t-note mt-1">Solo una consulta: no se crea ningún pedido.</p>
        </div>
      </aside>
    </div>
  );
}

function Field({
  label,
  error,
  className = "",
  children,
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactElement<React.InputHTMLAttributes<HTMLInputElement>>;
}) {
  const id = `f-${(children.props.name as string) ?? label}`;
  const control = cloneElement(children, {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-err` : undefined,
    className: `mt-1.5 w-full rounded-md border bg-shell/40 px-3 py-2.5 text-sm text-ink placeholder:text-stone/60 focus:border-ink focus:outline-none ${
      error ? "border-red-700" : "border-ink/20"
    }`,
  });
  return (
    <div className={className}>
      <label htmlFor={id} className="t-kicker">
        {label}
      </label>
      {control}
      {error ? (
        <p id={`${id}-err`} className="mt-1 text-xs font-semibold text-red-700">
          ⚠ {error}
        </p>
      ) : null}
    </div>
  );
}
