"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  BOTON_LABEL,
  EVENTO_LABEL,
  GENERO_LABEL,
  LIMITS,
  MAX_PRODUCTS,
  MIN_DAILY_BUDGET,
  OBJETIVO_LABEL,
  type Boton,
  type DraftData,
  type DraftState,
  type Evento,
  type Genero,
  type Objetivo,
  type ReviewItem,
} from "@/lib/campaign-draft";
import { formatPrice } from "@/lib/site";
import { activateDraftAction, discardDraftAction, duplicateDraftAction, publishDraftAction, saveDraftAction } from "../actions";

export type ProductOption = { sku: string; nombre: string; precio: number; foto: string | null; agotado: boolean; unidades: number | null };

type Props = {
  id: string;
  version: number;
  estado: DraftState;
  datos: DraftData;
  error: string | null;
  activada: boolean;
  products: ProductOption[];
  initialReview: ReviewItem[];
  maxDaily: number;
  roasEquilibrio: number | null;
  simulacion: boolean;
};

const card = "rounded-xl border border-ink/[0.06] bg-white p-5 shadow-[0_6px_20px_rgba(58,50,45,0.05)]";
const title = "t-section text-[0.8rem] sm:text-[0.8rem]";
const label = "block text-sm font-semibold text-ink";

export function DraftEditor(props: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [d, setD] = useState<DraftData>(props.datos);
  const [version, setVersion] = useState(props.version);
  const [dirty, setDirty] = useState(false);
  const [review, setReview] = useState<ReviewItem[]>(props.initialReview);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(props.error ? { ok: false, text: props.error } : null);
  const [simulated, setSimulated] = useState<unknown>(null);
  const [query, setQuery] = useState("");

  const editable = props.estado === "borrador" || props.estado === "incompleta";
  const bySku = useMemo(() => new Map(props.products.map((p) => [p.sku, p])), [props.products]);
  const selected = d.skus.map((s) => bySku.get(s)).filter((p): p is ProductOption => Boolean(p));
  const blocking = review.some((r) => r.nivel === "bloquea");

  const set = <K extends keyof DraftData>(k: K, v: DraftData[K]) => {
    setD((prev) => ({ ...prev, [k]: v }));
    setDirty(true);
  };
  const toggleSku = (sku: string) => {
    const has = d.skus.includes(sku);
    if (!has && d.skus.length >= MAX_PRODUCTS) return setMsg({ ok: false, text: `Máximo ${MAX_PRODUCTS} presentaciones.` });
    set("skus", has ? d.skus.filter((s) => s !== sku) : [...d.skus, sku]);
  };

  /** Guarda y devuelve la versión nueva (o null si falló). */
  const save = async (): Promise<number | null> => {
    const r = await saveDraftAction(props.id, version, d);
    if (!r.ok) {
      setMsg({ ok: false, text: r.error });
      return null;
    }
    setVersion(r.version);
    setReview(r.revision);
    setDirty(false);
    return r.version;
  };

  const onSave = () =>
    start(async () => {
      setMsg(null);
      if ((await save()) !== null) setMsg({ ok: true, text: "✓ Borrador guardado." });
    });

  const onPublish = () => {
    const retry = props.estado === "incompleta";
    const text = props.simulacion
      ? "Fuera de producción: se mostrará lo que se enviaría a Meta, sin crear nada. ¿Continuar?"
      : `${retry ? "¿Reintentar la publicación" : "¿Publicar"} «${d.nombre}» en Meta EN PAUSA? No gasta nada hasta que la actives.`;
    if (!confirm(text)) return;
    start(async () => {
      setMsg(null);
      setSimulated(null);
      const v = dirty ? await save() : version;
      if (v === null) return;
      const r = await publishDraftAction(props.id, v);
      if (!r.ok) {
        if (r.revision) setReview(r.revision);
        setMsg({ ok: false, text: r.error });
        router.refresh();
        return;
      }
      if (r.simulado) {
        setReview(r.revision);
        setSimulated(r.cuerpos);
        setMsg({ ok: true, text: "Simulación: esto es lo que se enviaría a Meta (todo en PAUSED). No se creó nada." });
        return;
      }
      setMsg({ ok: true, text: "✓ Publicada en pausa. Revísala en el Administrador de anuncios y actívala aquí cuando esté lista." });
      router.refresh();
    });
  };

  const onActivate = () => {
    if (!confirm(`¿Activar «${d.nombre}»? Empieza a gastar hasta ${formatPrice(d.presupuestoDiario)} por día.`)) return;
    start(async () => {
      setMsg(null);
      const r = await activateDraftAction(props.id);
      if (!r.ok) {
        if (r.revision) setReview(r.revision);
        setMsg({ ok: false, text: r.error });
        return;
      }
      setMsg({ ok: true, text: "✓ Campaña activa." });
      router.refresh();
    });
  };

  const onDiscard = () => {
    if (!confirm("¿Descartar este borrador? Si quedó algo creado en Meta, se archiva.")) return;
    start(async () => {
      const r = await discardDraftAction(props.id, version);
      if (r && !r.ok) setMsg({ ok: false, text: r.error });
    });
  };

  const onDuplicate = () => start(() => duplicateDraftAction(props.id));

  const q = query.trim().toLowerCase();
  const options = props.products.filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.sku.includes(q)).slice(0, 60);

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-6">
        {props.simulacion && (
          <p className="soft-panel rounded-2xl px-5 py-3 text-sm text-ink/85">
            ⓘ Modo simulación: este entorno no es producción. «Publicar» muestra lo que se enviaría a Meta sin crear nada (META_ADS_SANDBOX=1 para
            publicar de verdad).
          </p>
        )}

        <fieldset disabled={!editable || pending} className={card}>
          <legend className={title}>Campaña</legend>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className={label}>Nombre</span>
              <input className="admin-input mt-1" value={d.nombre} maxLength={LIMITS.nombre} placeholder="VENTAS_DAMA_COFRES_202612" onChange={(e) => set("nombre", e.target.value)} />
            </label>
            <label>
              <span className={label}>Tipo</span>
              <select className="admin-input mt-1" value={d.objetivo} onChange={(e) => set("objetivo", e.target.value as Objetivo)}>
                {Object.entries(OBJETIVO_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={label}>Optimizar para</span>
              <select className="admin-input mt-1" value={d.evento} onChange={(e) => set("evento", e.target.value as Evento)}>
                {Object.entries(EVENTO_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="t-note mt-1 block">«Compra» necesita unas 50 compras confirmadas por semana para aprender.</span>
            </label>
            <label>
              <span className={label}>Presupuesto diario (COP)</span>
              <input
                className="admin-input mt-1 tabular-nums"
                inputMode="numeric"
                value={d.presupuestoDiario ? String(d.presupuestoDiario) : ""}
                onChange={(e) => set("presupuestoDiario", Number(e.target.value.replace(/[^\d]/g, "")) || 0)}
              />
              <span className="t-note mt-1 block">
                Entre {formatPrice(MIN_DAILY_BUDGET)} y {formatPrice(props.maxDaily)}.
                {props.roasEquilibrio ? ` ROAS de equilibrio: ${props.roasEquilibrio.toLocaleString("es-CO", { maximumFractionDigits: 2 })}×.` : ""}
              </span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className={label}>Inicio</span>
                <input type="date" className="admin-input mt-1" value={d.inicio ?? ""} onChange={(e) => set("inicio", e.target.value || null)} />
              </label>
              <label>
                <span className={label}>Fin (opcional)</span>
                <input type="date" className="admin-input mt-1" value={d.fin ?? ""} onChange={(e) => set("fin", e.target.value || null)} />
              </label>
            </div>
          </div>
        </fieldset>

        <fieldset disabled={!editable || pending} className={card}>
          <legend className={title}>Público</legend>
          <p className="t-note mt-1">Colombia. Ubicaciones automáticas (Facebook, Instagram, Messenger y Threads según la cuenta).</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <label>
              <span className={label}>Edad desde</span>
              <input type="number" min={18} max={65} className="admin-input mt-1" value={d.edadMin} onChange={(e) => set("edadMin", Number(e.target.value))} />
            </label>
            <label>
              <span className={label}>Hasta (65 = 65 o más)</span>
              <input type="number" min={18} max={65} className="admin-input mt-1" value={d.edadMax} onChange={(e) => set("edadMax", Number(e.target.value))} />
            </label>
            <label>
              <span className={label}>Género</span>
              <select className="admin-input mt-1" value={d.genero} onChange={(e) => set("genero", e.target.value as Genero)}>
                {Object.entries(GENERO_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={d.advantage} onChange={(e) => set("advantage", e.target.checked)} />
            <span>
              <strong>Público Advantage+</strong> (recomendado): Meta busca compradores más allá de la edad y el género, que toma como sugerencias.
            </span>
          </label>
        </fieldset>

        <fieldset disabled={!editable || pending} className={card}>
          <legend className={title}>
            Productos ({d.skus.length}/{MAX_PRODUCTS})
          </legend>
          <p className="t-note mt-1">
            {d.objetivo === "catalogo"
              ? "Meta arma un anuncio dinámico con estas presentaciones del catálogo."
              : "Una presentación = anuncio de imagen; varias = carrusel. Precio y foto salen del catálogo."}
          </p>
          {selected.length > 0 && (
            <ol className="mt-3 flex flex-wrap gap-2">
              {selected.map((p, i) => (
                <li key={p.sku} className="inline-flex items-center gap-2 rounded-lg bg-linen px-2 py-1 text-[13px]">
                  <span className="t-note">{i + 1}.</span> {p.nombre}
                  <button type="button" onClick={() => toggleSku(p.sku)} aria-label={`Quitar ${p.nombre}`} className="text-stone">
                    ✕
                  </button>
                </li>
              ))}
            </ol>
          )}
          <label className="mt-3 block">
            <span className="sr-only">Buscar presentación</span>
            <input className="admin-input" placeholder="Buscar por nombre o SKU…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <ul className="mt-2 max-h-72 divide-y divide-ink/[0.06] overflow-y-auto text-sm">
            {options.map((p) => (
              <li key={p.sku}>
                <label className="flex cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" checked={d.skus.includes(p.sku)} onChange={() => toggleSku(p.sku)} />
                  <span className="flex-1">
                    <span className="t-name block text-[13px]">{p.nombre}</span>
                    <span className="t-note">{p.sku}</span>
                  </span>
                  <span className="t-price tabular-nums">{formatPrice(p.precio)}</span>
                  <StockBadge p={p} />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        <fieldset disabled={!editable || pending} className={card}>
          <legend className={title}>Anuncio</legend>
          <div className="mt-3 grid gap-4">
            <label>
              <span className={label}>Texto principal</span>
              <textarea className="admin-input mt-1 h-28 py-2" maxLength={LIMITS.texto} value={d.texto} onChange={(e) => set("texto", e.target.value)} />
              <span className="t-note mt-1 block">{d.texto.length} caracteres (se ven completos hasta 125).</span>
            </label>
            {d.objetivo === "ventas" && (
              <>
                <label>
                  <span className={label}>Titular</span>
                  <input className="admin-input mt-1" maxLength={LIMITS.titular} value={d.titular} onChange={(e) => set("titular", e.target.value)} />
                </label>
                <label>
                  <span className={label}>Descripción (opcional)</span>
                  <input className="admin-input mt-1" maxLength={LIMITS.descripcion} value={d.descripcion} onChange={(e) => set("descripcion", e.target.value)} />
                </label>
              </>
            )}
            <label>
              <span className={label}>Botón</span>
              <select className="admin-input mt-1" value={d.boton} onChange={(e) => set("boton", e.target.value as Boton)}>
                {Object.entries(BOTON_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <p className="t-note">Los parámetros de URL (utm) se agregan solos: el pedido queda asociado a esta campaña.</p>
          </div>
        </fieldset>

        {simulated !== null && (
          <section className={card}>
            <h2 className={title}>Lo que se enviaría a Meta</h2>
            <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-linen p-3 text-[12px]">{JSON.stringify(simulated, null, 2)}</pre>
          </section>
        )}
      </div>

      <aside className="space-y-6">
        <section className={card}>
          <h2 className={title}>Vista previa</h2>
          <Preview d={d} selected={selected} />
        </section>

        <section className={card} aria-live="polite">
          <h2 className={title}>Revisión</h2>
          {dirty && <p className="t-note mt-1">Guarda para actualizar la revisión.</p>}
          {review.length === 0 ? (
            <p className="mt-3 text-sm text-olive-deep">✓ Todo listo para publicar.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {review.map((r, i) => (
                <li key={i} className={r.nivel === "bloquea" ? "text-red-700" : "text-ink/85"}>
                  <span aria-hidden>{r.nivel === "bloquea" ? "✕ " : "⚠ "}</span>
                  <span className="sr-only">{r.nivel === "bloquea" ? "Bloquea: " : "Advertencia: "}</span>
                  {r.texto}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${card} space-y-3`}>
          {msg && <p className={`text-sm ${msg.ok ? "text-olive-deep" : "text-red-700"}`}>{msg.ok ? "" : "✕ "}{msg.text}</p>}
          {editable && (
            <>
              <button type="button" onClick={onSave} disabled={pending || !dirty} className="cta-secondary h-10 w-full ring-1 ring-ink/10 disabled:opacity-50">
                {pending ? "Un momento…" : dirty ? "Guardar borrador" : "✓ Guardado"}
              </button>
              <button type="button" onClick={onPublish} disabled={pending || (blocking && !dirty)} className="cta-primary h-10 w-full disabled:opacity-50">
                {props.estado === "incompleta" ? "Reintentar publicación (en pausa)" : "Publicar en pausa"}
              </button>
              {blocking && !dirty && <p className="t-note">Resuelve lo marcado con ✕ para poder publicar.</p>}
            </>
          )}
          {props.estado === "publicada" && !props.activada && (
            <button type="button" onClick={onActivate} disabled={pending || props.simulacion} className="cta-primary h-10 w-full disabled:opacity-50">
              Activar campaña
            </button>
          )}
          {props.estado === "publicada" && props.activada && (
            <p className="text-sm text-ink/85">● Activada desde la tienda. Páusala o cambia el presupuesto en la tabla de Campañas.</p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onDuplicate} disabled={pending} className="cta-secondary h-10 flex-1 ring-1 ring-ink/10 disabled:opacity-50">
              Duplicar
            </button>
            {props.estado !== "publicada" && props.estado !== "publicando" && (
              <button type="button" onClick={onDiscard} disabled={pending} className="cta-secondary h-10 flex-1 text-red-700 ring-1 ring-ink/10 disabled:opacity-50">
                Descartar
              </button>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}

function StockBadge({ p }: { p: ProductOption }) {
  if (p.agotado) return <span className="whitespace-nowrap rounded-md bg-red-50 px-2 py-0.5 text-[12px] font-semibold text-red-700">✕ Agotada</span>;
  if (!p.foto) return <span className="whitespace-nowrap rounded-md bg-red-50 px-2 py-0.5 text-[12px] font-semibold text-red-700">✕ Sin foto</span>;
  if (p.unidades === null) return <span className="whitespace-nowrap rounded-md bg-linen px-2 py-0.5 text-[12px] text-stone">○ Sin control</span>;
  return <span className="whitespace-nowrap rounded-md bg-cream px-2 py-0.5 text-[12px] font-semibold text-olive-deep">● {p.unidades} und.</span>;
}

/** Aproximación propia del anuncio (Meta puede mostrarlo distinto según la ubicación). */
function Preview({ d, selected }: { d: DraftData; selected: ProductOption[] }) {
  const cta = BOTON_LABEL[d.boton];
  const cards = d.objetivo === "catalogo" ? selected.slice(0, 3) : selected;
  return (
    <div className="mt-3 overflow-hidden rounded-xl ring-1 ring-ink/10">
      <p className="whitespace-pre-line px-3 py-2 text-[13px] text-ink">{d.texto || <span className="text-stone">Texto principal…</span>}</p>
      {cards.length === 0 ? (
        <div className="flex aspect-square items-center justify-center bg-linen text-sm text-stone">Elige productos</div>
      ) : (
        <div className="flex snap-x gap-2 overflow-x-auto bg-linen p-2">
          {cards.map((p) => (
            <figure key={p.sku} className={`shrink-0 snap-start overflow-hidden rounded-lg bg-white ${cards.length > 1 ? "w-[75%]" : "w-full"}`}>
              <div className="aspect-square bg-white">
                {p.foto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.foto} alt="" className="size-full object-contain" />
                ) : (
                  <div className="flex size-full items-center justify-center text-sm text-red-700">✕ Sin foto</div>
                )}
              </div>
              <figcaption className="flex items-center justify-between gap-2 px-2 py-2">
                <span className="min-w-0">
                  <span className="t-name block truncate text-[13px]">{cards.length > 1 || d.objetivo === "catalogo" ? p.nombre : d.titular || "Titular…"}</span>
                  <span className="t-note">{cards.length > 1 || d.objetivo === "catalogo" ? formatPrice(p.precio) : d.descripcion}</span>
                </span>
                <span className="shrink-0 rounded-md bg-linen px-2 py-1 text-[12px] font-semibold">{cta}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
