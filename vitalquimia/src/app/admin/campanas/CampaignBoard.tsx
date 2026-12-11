"use client";

// Pauta por niveles (spec 004): una tarjeta por campaña con su «salud» (sale o no, y por qué), y al abrirla
// sus conjuntos y anuncios, cada uno con su interruptor, estado y cifras. Meta solo entrega un anuncio si
// están encendidos la campaña, su conjunto y el anuncio.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  conCambios,
  contar,
  dejaSinNada,
  efectivoLocal,
  salud,
  textoPausa,
  type Estructura,
  type Status,
} from "@/lib/campaign-children";
import type { ConjuntoDetalle } from "@/lib/meta-ads";
import { formatPrice } from "@/lib/site";
import { changeAdsetBudget, changeCampaignBudget, changeCampaignStatus, changeChildStatus, loadCampaignTree } from "./actions";

export type CampaignRow = {
  id: string;
  nombre: string;
  estado: string;
  estadoReal: string;
  objetivo: string;
  presupuestoDiario: number | null;
  presupuestoTotal: number | null;
  gasto: number;
  cpm: number | null;
  frecuencia: number | null;
  ctr: number | null;
  cpc: number | null;
  compras: number;
  cpa: number | null;
  roas: number | null;
  pedidosReales: number;
  ventasReales: number;
  roasReal: number | null;
  /** Id del borrador si la campaña se creó desde la tienda (spec 003, CA-14). */
  desdeTienda: string | null;
  estructura: Estructura;
};

type Result = { ok: true } | { ok: false; error: string };
type Cambios = Record<string, { antes: Status; ahora: Status }>;

// ── Formato ──────────────────────────────────────────────────────────────────────────────────────
const money = (n: number | null) => (n === null ? "—" : formatPrice(Math.round(n)));
const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`);
const ratio = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })}×`);
const int = (n: number) => Math.round(n).toLocaleString("es-CO");

const OBJETIVO: Record<string, string> = {
  OUTCOME_SALES: "Ventas",
  OUTCOME_TRAFFIC: "Tráfico",
  OUTCOME_ENGAGEMENT: "Interacción",
  OUTCOME_AWARENESS: "Reconocimiento",
  OUTCOME_LEADS: "Clientes potenciales",
  OUTCOME_APP_PROMOTION: "Promoción de app",
};

// Estado efectivo con icono y palabra (nunca solo color).
const ESTADO: Record<string, { icon: string; word: string; cls: string }> = {
  ACTIVE: { icon: "●", word: "Saliendo", cls: "bg-cream text-olive-deep ring-1 ring-sand" },
  PAUSED: { icon: "❚❚", word: "Pausado", cls: "bg-linen text-stone" },
  CAMPAIGN_PAUSED: { icon: "⏸", word: "Campaña apagada", cls: "bg-linen text-stone" },
  ADSET_PAUSED: { icon: "⏸", word: "Conjunto apagado", cls: "bg-linen text-stone" },
  IN_PROCESS: { icon: "…", word: "Procesando", cls: "bg-peach text-ink" },
  PENDING_REVIEW: { icon: "…", word: "En revisión", cls: "bg-peach text-ink" },
  PREAPPROVED: { icon: "…", word: "En revisión", cls: "bg-peach text-ink" },
  PENDING_BILLING_INFO: { icon: "⚠", word: "Falta medio de pago", cls: "bg-red-50 text-red-700 ring-1 ring-red-200" },
  WITH_ISSUES: { icon: "⚠", word: "Con problemas", cls: "bg-red-50 text-red-700 ring-1 ring-red-200" },
  DISAPPROVED: { icon: "✕", word: "Rechazado", cls: "bg-red-50 text-red-700 ring-1 ring-red-200" },
};

function StatusChip({ efectivo }: { efectivo: string }) {
  const st = ESTADO[efectivo] ?? { icon: "•", word: efectivo.toLowerCase().replaceAll("_", " "), cls: "bg-linen text-stone" };
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-semibold ${st.cls}`}>
      <span aria-hidden>{st.icon}</span> {st.word}
    </span>
  );
}

/** Interruptor con área táctil de 44 px y etiqueta accesible (CA-10, CA-11). */
function Switch({ on, label, onToggle, disabled }: { on: boolean; label: string; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={onToggle}
      disabled={disabled}
      className="group -m-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full p-2 disabled:cursor-wait disabled:opacity-50"
    >
      <span className={`relative h-6 w-11 rounded-full transition-colors ${on ? "bg-olive-deep" : "bg-ink/20"} group-focus-visible:ring-2 group-focus-visible:ring-bronze group-focus-visible:ring-offset-2`}>
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`} />
      </span>
    </button>
  );
}

/** Presupuesto diario editable (campaña o conjunto). */
function Budget({
  nombre,
  daily,
  total,
  onSave,
  pending,
  enHijos,
}: {
  nombre: string;
  daily: number | null;
  total: number | null;
  onSave: (value: number) => void;
  pending: boolean;
  enHijos?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(daily ?? ""));
  if (daily === null) {
    return <span className="t-note">{total ? `Total ${money(total)}` : (enHijos ?? "—")}</span>;
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const v = Math.round(Number(value.replace(/[^\d]/g, "")));
    if (!v || v === daily) return setEditing(false);
    const up = v > daily ? " Meta puede gastar hasta un 75 % más en días buenos; el promedio semanal respeta el presupuesto." : "";
    if (confirm(`Presupuesto diario de «${nombre}»: ${money(daily)} → ${formatPrice(v)}.${up} ¿Aplicar?`)) {
      onSave(v);
      setEditing(false);
    }
  };
  if (editing) {
    return (
      <form onSubmit={save} className="flex items-center gap-1">
        <input
          aria-label={`Presupuesto diario de ${nombre} en pesos`}
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-9 w-28 rounded-md border border-ink/15 px-2 text-right tabular-nums"
          autoFocus
        />
        <button type="submit" disabled={pending} className="h-9 rounded-md bg-ink px-3 text-[12px] font-semibold text-shell">
          Guardar
        </button>
        <button type="button" onClick={() => setEditing(false)} className="h-9 px-2 text-[12px] text-stone" aria-label="Cancelar">
          ✕
        </button>
      </form>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setValue(String(daily));
        setEditing(true);
      }}
      disabled={pending}
      className="t-price inline-flex min-h-9 items-center gap-1 tabular-nums underline decoration-dotted underline-offset-4"
      title="Cambiar presupuesto diario"
    >
      {money(daily)}
      <span className="t-note no-underline">/día ✎</span>
    </button>
  );
}

/** Cifra con etiqueta. `big` para las que deciden (inversión, CPA, ROAS). */
function Stat({ label, value, note, big }: { label: string; value: string; note?: string; big?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="t-kicker text-[10px]">{label}</dt>
      <dd className={`t-price tabular-nums text-ink ${big ? "text-lg sm:text-xl" : "text-sm"}`}>{value}</dd>
      {note && <dd className="t-note truncate">{note}</dd>}
    </div>
  );
}

// ── Tablero ──────────────────────────────────────────────────────────────────────────────────────

export function CampaignBoard({ rows, dias }: { rows: CampaignRow[]; dias: number }) {
  if (!rows.length) return <p className="t-note mt-3">La cuenta no tiene campañas activas ni pausadas.</p>;
  return (
    <ul className="mt-4 space-y-4">
      {rows.map((r) => (
        <CampaignCard key={r.id} row={r} dias={dias} />
      ))}
    </ul>
  );
}

function CampaignCard({ row: r, dias }: { row: CampaignRow; dias: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [tree, setTree] = useState<ConjuntoDetalle[] | null>(null);
  const [treeError, setTreeError] = useState<{ error: string; limite: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [cambios, setCambios] = useState<Cambios>({});

  // Lo más fresco: el detalle si ya se abrió; si no, los estados que vinieron con la página. Encima, los
  // cambios hechos desde aquí mientras Meta no muestre otro valor.
  const base: Estructura = tree
    ? {
        conjuntos: tree.map((c) => ({ id: c.id, status: c.status, efectivo: c.efectivo })),
        anuncios: tree.flatMap((c) => c.anuncios.map((a) => ({ id: a.id, conjunto: c.id, status: a.status, efectivo: a.efectivo }))),
      }
    : r.estructura;
  const estructura = conCambios(base, cambios);
  const hijos = contar(estructura);
  const s = salud(r.estado, r.estadoReal, estructura);
  const pausaTexto = textoPausa(hijos);
  const active = r.estado === "ACTIVE";
  const statusOf = (id: string) => [...estructura.conjuntos, ...estructura.anuncios].find((n) => n.id === id)?.status;

  const run = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) setError(res.error);
      else after?.();
    });

  const toggleCampaign = () => {
    if (active) {
      if (confirm(`¿Pausar «${r.nombre}»? Deja de mostrarse y de gastar de inmediato. Sus conjuntos y anuncios quedan como están.`)) {
        run(() => changeCampaignStatus(r.id, "PAUSED"), () => router.refresh());
      }
      return;
    }
    const gasto = r.presupuestoDiario ? ` hasta ${formatPrice(r.presupuestoDiario)} por día` : "";
    if (!confirm(`¿Activar «${r.nombre}»? Empieza a gastar${gasto}.`)) return;
    const conHijos =
      pausaTexto !== "" &&
      confirm(`«${r.nombre}» tiene ${pausaTexto} en pausa.\n\nAceptar: encenderlos también.\nCancelar: activar solo la campaña.`);
    run(() => changeCampaignStatus(r.id, "ACTIVE", conHijos), () => {
      setTree(null);
      setCambios({});
      router.refresh();
      if (open) void load();
    });
  };

  const encenderHijos = () => {
    if (confirm(`¿Encender ${pausaTexto} en pausa de «${r.nombre}»? La campaña empieza a mostrarse y a gastar.`)) {
      run(() => changeCampaignStatus(r.id, "ACTIVE", true), () => {
        setTree(null);
        setCambios({});
        router.refresh();
        if (open) void load();
      });
    }
  };

  const toggleChild = (nivel: "conjunto" | "anuncio", id: string, nombre: string) => {
    const actual = statusOf(id) ?? "PAUSED";
    const next = actual === "ACTIVE" ? "PAUSED" : "ACTIVE";
    let msg =
      next === "PAUSED"
        ? `¿Pausar el ${nivel} «${nombre}»?`
        : `¿Activar el ${nivel} «${nombre}»?${active ? " Empieza a mostrarse y a gastar." : " La campaña está en pausa: no saldrá hasta activarla."}`;
    if (next === "PAUSED" && dejaSinNada(r.estado, estructura, nivel, id)) {
      msg += `\n\n⚠ Es lo único encendido: «${r.nombre}» dejará de mostrarse.`;
    }
    if (!confirm(msg)) return;
    run(() => changeChildStatus(nivel, id, next), () => setCambios((c) => ({ ...c, [id]: { antes: actual, ahora: next } })));
  };

  const saveAdsetBudget = (id: string, value: number, seen: number) =>
    run(() => changeAdsetBudget(id, value, seen), () =>
      setTree((t) => t?.map((c) => (c.id === id ? { ...c, presupuestoDiario: value } : c)) ?? t),
    );

  async function load() {
    setLoading(true);
    setTreeError(null);
    const res = await loadCampaignTree(r.id, dias);
    setLoading(false);
    if (res.ok) {
      setTree(res.conjuntos);
      setCambios({});
    } else setTreeError({ error: res.error, limite: res.limite });
  }

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next && !tree && !loading) void load(); // solo la primera vez (CA-2)
  };

  return (
    <li
      className={`overflow-hidden rounded-xl border bg-white shadow-[0_6px_20px_rgba(58,50,45,0.05)] transition-opacity ${
        pending ? "opacity-70" : ""
      } ${s.sale ? "border-ink/[0.06]" : active ? "border-terracotta/40" : "border-ink/[0.06]"}`}
    >
      {/* Encabezado: nombre, objetivo, interruptor de la campaña */}
      <div className="flex items-start gap-3 px-4 pt-4 sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="t-kicker text-[10px] text-bronze-deep">
            Campaña · {OBJETIVO[r.objetivo] ?? r.objetivo.replace("OUTCOME_", "").toLowerCase()}
            {r.desdeTienda && (
              <Link href={`/admin/campanas/borradores/${r.desdeTienda}`} className="ml-2 normal-case tracking-normal underline">
                ✎ Desde la tienda
              </Link>
            )}
          </p>
          <h3 className="t-name mt-0.5 text-base break-words sm:text-lg">{r.nombre}</h3>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <span className={`whitespace-nowrap text-[12px] font-semibold ${active ? "text-olive-deep" : "text-stone"}`}>
            <span aria-hidden>{active ? "●" : "❚❚"}</span> {active ? "Encendida" : "Apagada"}
          </span>
          <button
            type="button"
            onClick={toggleCampaign}
            disabled={pending}
            aria-label={`${active ? "Pausar" : "Activar"} la campaña «${r.nombre}»`}
            className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold transition disabled:cursor-wait disabled:opacity-50 ${
              active ? "bg-white text-ink ring-1 ring-ink/20 hover:bg-linen" : "bg-olive-deep text-shell hover:bg-olive"
            }`}
          >
            <span aria-hidden>{active ? "❚❚" : "▶"}</span> {active ? "Pausar campaña" : "Activar campaña"}
          </button>
        </div>
      </div>

      {/* Franja de salud (CA-5) */}
      <div
        className={`mx-4 mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-[13px] sm:mx-5 ${
          s.sale ? "bg-cream text-olive-deep" : active ? "bg-rose-sand/60 text-ink" : "bg-linen text-stone"
        }`}
      >
        <span className="font-semibold">
          <span aria-hidden>{s.sale ? "●" : active ? "⚠" : "⏸"}</span> {s.sale ? "Saliendo" : `No sale: ${s.motivo.toLowerCase()}`}
        </span>
        <span className="t-note">
          Conjuntos {hijos.conjuntos.encendidos}/{hijos.conjuntos.total} · Anuncios {hijos.anuncios.encendidos}/{hijos.anuncios.total} encendidos
        </span>
        {active && !s.sale && pausaTexto && (s.nivel === "conjuntos" || s.nivel === "anuncios") && (
          <button type="button" onClick={encenderHijos} disabled={pending} className="ml-auto min-h-9 font-semibold text-bronze-deep underline">
            Encender {pausaTexto}
          </button>
        )}
      </div>

      {/* Cifras: las que deciden grandes, el resto secundarias */}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-3 sm:px-5 lg:grid-cols-6">
        <div className="min-w-0">
          <dt className="t-kicker text-[10px]">Presupuesto</dt>
          <dd className="mt-0.5">
            <Budget
              nombre={r.nombre}
              daily={r.presupuestoDiario}
              total={r.presupuestoTotal}
              pending={pending}
              enHijos="En los conjuntos ↓"
              onSave={(v) => run(() => changeCampaignBudget(r.id, v, r.presupuestoDiario ?? 0), () => router.refresh())}
            />
          </dd>
        </div>
        <Stat big label="Inversión" value={money(r.gasto)} note={`CPM ${money(r.cpm)}`} />
        <Stat big label="Compras · CPA" value={`${int(r.compras)} · ${money(r.cpa)}`} note="según Meta" />
        <Stat big label="ROAS Meta" value={ratio(r.roas)} />
        <Stat
          big
          label="Ventas reales"
          value={r.pedidosReales ? formatPrice(r.ventasReales) : "—"}
          note={r.pedidosReales ? `${r.pedidosReales} confirmados · ROAS ${ratio(r.roasReal)}` : "sin pedidos confirmados"}
        />
        <Stat label="CTR · CPC" value={`${pct(r.ctr)} · ${money(r.cpc)}`} note={r.frecuencia === null ? undefined : `frecuencia ${r.frecuencia.toLocaleString("es-CO", { maximumFractionDigits: 2 })}`} />
      </dl>

      {error && (
        <p className="mx-4 mb-3 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700 sm:mx-5" role="alert">
          ✕ {error}
        </p>
      )}

      {/* Conjuntos y anuncios */}
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        aria-controls={`arbol-${r.id}`}
        className="flex min-h-11 w-full items-center gap-2 border-t border-ink/[0.06] bg-shell px-4 text-left text-[13px] font-semibold text-ink hover:bg-linen sm:px-5"
      >
        <span aria-hidden className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>
          ▸
        </span>
        {open ? "Ocultar" : "Ver"} conjuntos y anuncios
        <span className="t-note font-medium">
          ({hijos.conjuntos.total} · {hijos.anuncios.total})
        </span>
      </button>

      {open && (
        <div id={`arbol-${r.id}`} className="border-t border-ink/[0.06] bg-shell/60 px-3 pb-4 pt-2 sm:px-5">
          {loading && <p className="t-note py-3">Consultando Meta…</p>}
          {treeError && (
            <p className={`my-2 rounded-md px-3 py-2 text-[13px] ${treeError.limite ? "bg-peach text-ink" : "bg-red-50 text-red-700"}`} role="alert">
              {treeError.limite ? "⏳ " : "✕ "}
              {treeError.error}{" "}
              <button type="button" onClick={() => void load()} className="font-semibold underline">
                Reintentar
              </button>
            </p>
          )}
          {tree && !tree.length && <p className="t-note py-3">Esta campaña no tiene conjuntos activos ni pausados.</p>}
          {tree && (
            <ul className="space-y-3">
              {tree.map((c) => {
                const cStatus = statusOf(c.id) ?? c.status;
                const cOn = cStatus === "ACTIVE";
                return (
                  <li key={c.id} className="rounded-lg bg-white ring-1 ring-ink/[0.06]">
                    <div className="flex items-start gap-3 px-3 pt-3">
                      <div className="min-w-0 flex-1">
                        <p className="t-kicker text-[10px]">Conjunto · público y ubicaciones</p>
                        <p className="t-name text-[14px] break-words">{c.nombre}</p>
                        <div className="mt-1">
                          <StatusChip efectivo={efectivoLocal(cStatus, c.efectivo, r.estado)} />
                        </div>
                      </div>
                      <Switch on={cOn} label={`${cOn ? "Pausar" : "Activar"} el conjunto «${c.nombre}»`} onToggle={() => toggleChild("conjunto", c.id, c.nombre)} disabled={pending} />
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-4">
                      <div className="min-w-0">
                        <dt className="t-kicker text-[10px]">Presupuesto</dt>
                        <dd className="mt-0.5">
                          <Budget
                            nombre={c.nombre}
                            daily={c.presupuestoDiario}
                            total={c.presupuestoTotal}
                            pending={pending}
                            enHijos="En la campaña"
                            onSave={(v) => saveAdsetBudget(c.id, v, c.presupuestoDiario ?? 0)}
                          />
                        </dd>
                      </div>
                      <Stat label="Inversión" value={money(c.metricas.gasto)} />
                      <Stat label="Compras · CPA" value={`${int(c.metricas.compras)} · ${money(c.metricas.cpa)}`} />
                      <Stat label="CTR · CPC" value={`${pct(c.metricas.ctr)} · ${money(c.metricas.cpc)}`} />
                    </dl>

                    {/* Anuncios del conjunto, con línea guía */}
                    <ul className="ml-3 space-y-2 border-l-2 border-sand pb-3 pl-3 pr-3 sm:ml-5 sm:pl-4">
                      {!c.anuncios.length && <li className="t-note">Sin anuncios.</li>}
                      {c.anuncios.map((a) => {
                        const aStatus = statusOf(a.id) ?? a.status;
                        const aOn = aStatus === "ACTIVE";
                        return (
                          <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-md bg-shell px-2 py-2">
                            {a.miniatura ? (
                              // Miniatura que da Meta (URL firmada que caduca): no pasa por next/image.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={a.miniatura} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover ring-1 ring-ink/10" />
                            ) : (
                              <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-linen text-stone">
                                ▣
                              </span>
                            )}
                            <div className="min-w-0 flex-1 basis-40">
                              <p className="t-kicker text-[10px]">Anuncio</p>
                              <p className="text-[13px] font-semibold break-words text-ink">{a.nombre}</p>
                              <StatusChip efectivo={efectivoLocal(aStatus, a.efectivo, r.estado, cStatus)} />
                            </div>
                            <dl className="grid flex-1 basis-60 grid-cols-3 gap-x-3">
                              <Stat label="Inversión" value={money(a.metricas.gasto)} />
                              <Stat label="CPA" value={money(a.metricas.cpa)} note={`${int(a.metricas.compras)} compras`} />
                              <Stat label="CTR" value={pct(a.metricas.ctr)} note={`CPC ${money(a.metricas.cpc)}`} />
                            </dl>
                            <Switch on={aOn} label={`${aOn ? "Pausar" : "Activar"} el anuncio «${a.nombre}»`} onToggle={() => toggleChild("anuncio", a.id, a.nombre)} disabled={pending} />
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
