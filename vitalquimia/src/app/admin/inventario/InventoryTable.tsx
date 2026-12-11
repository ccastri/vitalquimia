"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { InventoryRow } from "@/lib/inventory";
import { LEVEL_LABEL, stockLevel, type StockLevel } from "@/lib/stock-shared";
import { adjustUnits, registerEntry, stopControl } from "./actions";

const LEVEL_CLS: Record<StockLevel, string> = {
  disponible: "bg-cream text-olive-deep ring-1 ring-sand",
  bajo: "bg-peach text-ink",
  agotado: "bg-red-50 text-red-700 ring-1 ring-red-200",
  sin_control: "bg-linen text-stone",
};

const FILTERS: { id: "todos" | StockLevel; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "bajo", label: "⚠ Bajo" },
  { id: "agotado", label: "✕ Agotado" },
  { id: "disponible", label: "✓ Disponible" },
  { id: "sin_control", label: "— Sin control" },
];

const plain = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function InventoryTable({ rows, threshold, isAdmin }: { rows: InventoryRow[]; threshold: number; isAdmin: boolean }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("todos");
  const [hidden, setHidden] = useState(false);

  const visible = useMemo(() => {
    const words = plain(q).split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      if (!hidden && !r.visible) return false;
      if (filter !== "todos" && stockLevel(r.unidades, threshold) !== filter) return false;
      const text = plain(`${r.nombre} ${r.presentacion} ${r.casa} ${r.sku}`);
      return words.every((w) => text.includes(w));
    });
  }, [rows, q, filter, hidden, threshold]);

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="inv-q">
          Buscar presentación
        </label>
        <input
          id="inv-q"
          type="search"
          placeholder="Buscar por nombre, casa o presentación"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-10 min-w-[240px] flex-1 rounded-md border border-ink/15 px-3 text-sm"
        />
        <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-md px-3 py-1.5 text-[12px] font-semibold ${filter === f.id ? "bg-ink text-shell" : "bg-white text-ink ring-1 ring-ink/10"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-[13px] text-stone">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Incluir ocultas
        </label>
      </div>
      <p className="t-note mt-2">{visible.length} presentaciones</p>

      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="t-kicker text-left">
              <th className="py-2 font-bold">Presentación</th>
              <th className="py-2 font-bold">Estado</th>
              <th className="py-2 text-right font-bold">Unidades</th>
              <th className="py-2 text-right font-bold">Por confirmar</th>
              <th className="py-2 text-right font-bold">Disponible</th>
              <th className="py-2 pl-4 font-bold">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <Row key={r.sku} row={r} threshold={threshold} isAdmin={isAdmin} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Row({ row: r, threshold, isAdmin }: { row: InventoryRow; threshold: number; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | "entrada" | "ajuste">(null);
  const [value, setValue] = useState("");
  const [nota, setNota] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const level = stockLevel(r.unidades, threshold);
  const label = LEVEL_LABEL[level];
  const controlled = r.unidades !== null;

  const run = (fn: () => Promise<{ ok: true; saldo: number | null } | { ok: false; error: string }>, done: (saldo: number | null) => string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setMsg({ ok: true, text: done(res.saldo) });
      setMode(null);
      setValue("");
      setNota("");
      router.refresh();
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Math.floor(Number(value.replace(/[^\d]/g, "")));
    if (value.trim() === "" || !Number.isFinite(n)) return setMsg({ ok: false, text: "Escribe un número." });
    if (mode === "entrada") run(() => registerEntry(r.sku, n, nota), (s) => `✓ Entrada de ${n}. Quedan ${s}.`);
    else if (mode === "ajuste") {
      if (!confirm(`¿Fijar ${r.nombre} (${r.presentacion}) en ${n} unidades? Antes: ${r.unidades ?? "sin control"}.`)) return;
      run(() => adjustUnits(r.sku, n, r.unidades, nota), (s) => `✓ Ajustado a ${s}.`);
    }
  };

  const release = () => {
    if (!confirm(`¿Dejar ${r.nombre} (${r.presentacion}) sin control? Se venderá sin límite.`)) return;
    run(() => stopControl(r.sku, r.unidades ?? 0), () => "✓ Sin control.");
  };

  return (
    <tr className={`border-t border-ink/[0.06] align-top ${pending ? "opacity-60" : ""} ${r.visible ? "" : "text-stone"}`}>
      <td className="py-2.5 pr-3">
        <span className="t-name block text-[13px]">{r.nombre}</span>
        <span className="t-note">
          {r.presentacion}
          {r.casa ? ` · ${r.casa}` : ""}
          {!r.visible ? " · oculta" : ""}
          {r.agotadoManual ? " · marcada agotada en Catálogo" : ""}
        </span>
      </td>
      <td className="py-2.5 pr-3">
        <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-semibold ${LEVEL_CLS[level]}`}>
          <span aria-hidden>{label.icon}</span> {label.word}
        </span>
      </td>
      <td className="t-price py-2.5 text-right tabular-nums">{controlled ? r.unidades : "—"}</td>
      <td className="t-price py-2.5 text-right tabular-nums">{r.porConfirmar || "—"}</td>
      <td className="t-price py-2.5 text-right tabular-nums">
        {controlled ? (
          <span className={r.unidades! - r.porConfirmar < 0 ? "font-semibold text-red-700" : ""}>
            {r.unidades! - r.porConfirmar < 0 ? "⚠ " : ""}
            {r.unidades! - r.porConfirmar}
          </span>
        ) : (
          "—"
        )}
      </td>
      <td className="py-2.5 pl-4">
        {mode ? (
          <form onSubmit={submit} className="flex flex-wrap items-center gap-1.5">
            <label className="sr-only" htmlFor={`u-${r.sku}`}>
              {mode === "entrada" ? "Unidades que llegaron" : "Unidades contadas"}
            </label>
            <input
              id={`u-${r.sku}`}
              inputMode="numeric"
              autoFocus
              placeholder={mode === "entrada" ? "Llegaron" : "Unidades"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-8 w-24 rounded-md border border-ink/15 px-2 text-right tabular-nums"
            />
            <label className="sr-only" htmlFor={`n-${r.sku}`}>
              Nota
            </label>
            <input
              id={`n-${r.sku}`}
              placeholder="Nota (opcional)"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              className="h-8 w-40 rounded-md border border-ink/15 px-2"
            />
            <button type="submit" disabled={pending} className="rounded-md bg-ink px-2.5 py-1 text-[12px] font-semibold text-shell">
              Guardar
            </button>
            <button type="button" onClick={() => setMode(null)} className="px-1 text-[12px] text-stone" aria-label="Cancelar">
              ✕
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-3 text-[12px] font-semibold">
            {controlled && (
              <button type="button" onClick={() => setMode("entrada")} className="text-bronze-deep underline">
                + Entrada
              </button>
            )}
            {isAdmin && (
              <button type="button" onClick={() => setMode("ajuste")} className="text-bronze-deep underline">
                {controlled ? "Ajustar" : "Empezar control"}
              </button>
            )}
            {isAdmin && controlled && (
              <button type="button" onClick={release} className="text-stone underline">
                Dejar sin control
              </button>
            )}
          </div>
        )}
        {msg && <p className={`mt-1 text-[12px] ${msg.ok ? "text-olive-deep" : "text-red-700"}`}>{msg.text}</p>}
      </td>
    </tr>
  );
}
