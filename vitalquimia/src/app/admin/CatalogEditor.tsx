"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  GENDERS,
  PRESENTATIONS,
  TYPES,
  emptyRow,
  rowKey,
  type CatalogRow,
} from "@/lib/catalog-rows";
import { formatPrice } from "@/lib/site";
import { createUploadUrl, saveRow } from "./actions";
import { BulkImport } from "./BulkImport";
import { PriceListImport } from "./PriceListImport";

type Editing = { originalKey: string | null; row: CatalogRow };

/** Lado mayor máximo de una foto subida: suficiente para la ficha y la grilla, sin archivos de varios MB. */
const MAX_PHOTO_SIDE = 1600;

/**
 * Reduce la foto en el navegador antes de subirla (WebP, máx. 1600 px). Las fotos de celular pesan
 * 3–8 MB y la tienda nunca las muestra a más de ~1200 px. Si el navegador no puede, sube la original.
 */
async function compressPhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" });
  } catch {
    return file;
  }
}

export function CatalogEditor({ initialRows, canEdit = true }: { initialRows: CatalogRow[]; canEdit?: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  // Si el servidor trae otro catálogo (p. ej. después de aprobar precios sugeridos), se muestra ese.
  const [prevInitial, setPrevInitial] = useState(initialRows);
  if (initialRows !== prevInitial) {
    setPrevInitial(initialRows);
    setRows(initialRows);
  }
  const [query, setQuery] = useState("");
  const [showInactive, setShowInactive] = useState(true);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // Cargar Excel tiene dos caminos: la lista de precios (sugerencias por aprobar) o el catálogo completo.
  const [importing, setImporting] = useState<null | "precios" | "catalogo">(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const choose = (what: "precios" | "catalogo") => {
    menu.current?.removeAttribute("open");
    setImporting(what);
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (showInactive || r.activo === "SI") &&
        (!q || `${r.nombre} ${r.casa} ${r.id}`.toLowerCase().includes(q)),
    );
  }, [rows, query, showInactive]);

  const withoutPhoto = rows.filter((r) => r.activo === "SI" && !r.foto).length;
  const soldOut = rows.filter((r) => r.activo === "SI" && r.agotado === "SI").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, casa o id…"
          aria-label="Buscar producto"
          className="admin-input max-w-sm flex-1"
        />
        <label className="flex items-center gap-2 text-sm text-stone">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Mostrar ocultos
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <a href="/admin/catalogo/exportar" download className="cta-secondary h-11 ring-1 ring-ink/10">
            ⬇ Descargar Excel
          </a>
          {canEdit && (
            <details ref={menu} className="relative">
              <summary className="cta-secondary h-11 cursor-pointer list-none ring-1 ring-ink/10 [&::-webkit-details-marker]:hidden">
                ⬆ Cargar Excel ▾
              </summary>
              <div className="absolute right-0 z-30 mt-2 w-80 overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-ink/10">
                <button type="button" onClick={() => choose("precios")} className="block w-full px-4 py-3 text-left hover:bg-cream">
                  <span className="t-name text-sm">Lista de precios</span>
                  <span className="t-note block text-xs">
                    Formato «Vitalquimia SAS.xlsx» (Perfume + precio). Quedan como precios sugeridos para aprobar.
                  </span>
                </button>
                <button type="button" onClick={() => choose("catalogo")} className="block w-full border-t border-ink/[0.06] px-4 py-3 text-left hover:bg-cream">
                  <span className="t-name text-sm">Catálogo completo</span>
                  <span className="t-note block text-xs">El archivo de «Descargar Excel», editado. Muestra los cambios antes de aplicar.</span>
                </button>
              </div>
            </details>
          )}
        </div>
        {canEdit && (
          <button
            type="button"
            className="cta-primary"
            onClick={() => setEditing({ originalKey: null, row: emptyRow() })}
          >
            + Nuevo producto
          </button>
        )}
      </div>

      <p className="text-sm text-stone">
        {rows.length} presentaciones · {withoutPhoto} activas sin foto · {soldOut} agotadas
        {flash && <span className="ml-3 text-olive-deep">✓ {flash}</span>}
      </p>

      <ul className="divide-y divide-sand overflow-hidden rounded-2xl border border-sand bg-cream/70">
        {visible.map((r) => {
          const key = rowKey(r);
          return (
            <li key={key} className="flex items-center gap-4 px-4 py-3">
              <Thumb src={r.foto} alt={r.nombre} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">
                  {r.nombre}
                  {r.nuevo === "SI" && <span className="eyebrow ml-2 text-bronze">Nuevo</span>}
                </p>
                <p className="truncate text-sm text-stone">
                  {r.casa} · {r.para} · {[r.ml && `${r.ml} ml`, r.presentacion].filter(Boolean).join(" · ") || "Único"}
                </p>
              </div>
              <p className="hidden w-28 text-right text-sm text-oak sm:block">
                {r.precio ? formatPrice(Number(r.precio)) : "—"}
              </p>
              <span
                className={`hidden w-20 text-center text-xs sm:block ${
                  r.activo !== "SI" ? "text-stone/60" : r.agotado === "SI" ? "font-semibold text-bronze-deep" : "text-olive-deep"
                }`}
              >
                {r.activo !== "SI" ? "○ Oculto" : r.agotado === "SI" ? "◌ Agotado" : "● Visible"}
              </span>
              {canEdit && (
                <button
                  type="button"
                  className="cta-secondary h-9 px-4"
                  onClick={() => setEditing({ originalKey: key, row: { ...r, agotado: r.agotado || "NO" } })}
                >
                  Editar
                </button>
              )}
            </li>
          );
        })}
        {!visible.length && <li className="px-4 py-6 text-center text-stone">Sin resultados.</li>}
      </ul>

      {importing === "precios" && <PriceListImport onClose={() => setImporting(null)} onLoaded={() => router.refresh()} />}

      {importing === "catalogo" && (
        <BulkImport
          onClose={() => setImporting(null)}
          onApplied={(next, text) => {
            setRows(next);
            setImporting(null);
            setFlash(text);
            router.refresh();
          }}
        />
      )}

      {editing && (
        <RowForm
          key={editing.originalKey ?? "new"}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={(next, name) => {
            setRows(next);
            setEditing(null);
            setFlash(`${name} guardado. La tienda ya muestra el cambio.`);
            router.refresh(); // actualiza el historial de cambios de abajo
          }}
        />
      )}
    </div>
  );
}

function Thumb({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-linen">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail, any S3 host
        <img src={src} alt={alt} loading="lazy" className="size-full object-contain mix-blend-multiply" />
      ) : (
        <span className="text-[10px] uppercase tracking-widest text-stone/60">Sin foto</span>
      )}
    </div>
  );
}

function RowForm({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onSaved: (rows: CatalogRow[], name: string) => void;
}) {
  const [row, setRow] = useState(editing.row);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, startSaving] = useTransition();
  const isNew = editing.originalKey === null;
  const set = (field: keyof CatalogRow) => (value: string) => setRow((r) => ({ ...r, [field]: value }));

  async function upload(original: File) {
    setError(null);
    setUploading(true);
    try {
      const file = await compressPhoto(original);
      const ticket = await createUploadUrl({
        product: row.id || row.nombre,
        contentType: file.type,
        size: file.size,
      });
      if ("error" in ticket) throw new Error(ticket.error);

      const form = new FormData();
      for (const [k, v] of Object.entries(ticket.fields)) form.append(k, v);
      form.append("file", file); // must be the last field
      const res = await fetch(ticket.url, { method: "POST", body: form });
      if (!res.ok) throw new Error(`S3 rechazó la foto (HTTP ${res.status}).`);
      set("foto")(ticket.publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la foto.");
    } finally {
      setUploading(false);
    }
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startSaving(async () => {
      const result = await saveRow(editing.originalKey, row);
      if (result.ok) onSaved(result.rows, row.nombre);
      else setError(result.error);
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? "Nuevo producto" : `Editar ${editing.row.nombre}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <form
        onSubmit={save}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-[2rem] bg-cream px-5 py-6 shadow-2xl sm:rounded-[2rem] sm:px-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-display text-2xl tracking-[0.06em] text-oak">
            {isNew ? "NUEVO PRODUCTO" : editing.row.nombre.toUpperCase()}
          </h2>
          <button type="button" onClick={onClose} className="text-2xl leading-none text-stone" aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="mt-6 flex flex-col gap-5 sm:flex-row">
          <div className="flex flex-col items-center gap-3 sm:w-44">
            <div className="flex size-40 items-center justify-center overflow-hidden rounded-2xl bg-linen">
              {row.foto ? (
                // eslint-disable-next-line @next/next/no-img-element -- preview of the uploaded photo
                <img src={row.foto} alt="" className="size-full object-contain mix-blend-multiply" />
              ) : (
                <span className="text-xs uppercase tracking-widest text-stone/60">Sin foto</span>
              )}
            </div>
            <label className={`cta-secondary h-10 w-full cursor-pointer px-3 ${uploading ? "opacity-60" : ""}`}>
              {uploading ? "Subiendo…" : row.foto ? "Cambiar foto" : "Subir foto"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(file);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="text-center text-xs text-stone">
              PNG, JPG o WebP · ideal cuadrada, fondo claro. Se reduce sola a 1600 px antes de subirla.
            </p>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-3">
            <Field label="Nombre" className="col-span-2">
              <input required value={row.nombre} onChange={(e) => set("nombre")(e.target.value)} className="admin-input" />
            </Field>
            <Field label="Id (dirección en la tienda)" className="col-span-2">
              <input
                value={row.id}
                onChange={(e) => set("id")(e.target.value)}
                placeholder="se genera del nombre"
                disabled={!isNew}
                className="admin-input disabled:opacity-60"
              />
            </Field>
            <Field label="Casa">
              <input value={row.casa} onChange={(e) => set("casa")(e.target.value)} placeholder="Línea árabe" className="admin-input" />
            </Field>
            <Field label="Para">
              <Select value={row.para} options={GENDERS} onChange={set("para")} />
            </Field>
            <Field label="Tipo">
              <Select value={row.tipo} options={TYPES} onChange={set("tipo")} />
            </Field>
            <Field label="Presentación">
              <Select value={row.presentacion} options={PRESENTATIONS} onChange={set("presentacion")} />
            </Field>
            <Field label="ml">
              <input inputMode="numeric" value={row.ml} onChange={(e) => set("ml")(e.target.value)} className="admin-input" />
            </Field>
            <Field label="Precio de venta">
              <input required inputMode="numeric" value={row.precio} onChange={(e) => set("precio")(e.target.value)} className="admin-input" />
            </Field>
            <Field label="Costo (privado)">
              <input inputMode="numeric" value={row.costo} onChange={(e) => set("costo")(e.target.value)} className="admin-input" />
            </Field>
            <div className="col-span-2 flex flex-wrap gap-5 pt-1 text-sm text-ink">
              <Toggle label="Visible en la tienda" checked={row.activo === "SI"} onChange={(v) => set("activo")(v ? "SI" : "NO")} />
              <Toggle label="Nuevo lanzamiento" checked={row.nuevo === "SI"} onChange={(v) => set("nuevo")(v ? "SI" : "NO")} />
              <Toggle
                label="Agotado (se ve, no se vende)"
                checked={row.agotado === "SI"}
                onChange={(v) => set("agotado")(v ? "SI" : "NO")}
              />
            </div>
          </div>
        </div>

        {row.actualizado_por && (
          <p className="mt-4 text-xs text-stone">
            Última edición: {row.actualizado_por}
            {row.actualizado && ` · ${new Date(row.actualizado).toLocaleString("es-CO")}`}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="cta-secondary">
            Cancelar
          </button>
          <button type="submit" disabled={saving || uploading} className="cta-primary disabled:opacity-60">
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="eyebrow text-[0.62rem] text-stone">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Select({
  value,
  options,
  onChange,
}: {
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="admin-input">
      {options.map((o) => (
        <option key={o} value={o}>
          {o || "—"}
        </option>
      ))}
    </select>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
