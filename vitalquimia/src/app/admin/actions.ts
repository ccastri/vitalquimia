"use server";

import { randomBytes } from "node:crypto";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { checkCredentials, endSession, requireOperator, startSession } from "@/lib/admin-session";
import { ordersEnabled, setOrderState, type StateChange } from "@/lib/orders";
import { ORDER_STATES, type OrderState } from "@/lib/orders-shared";
import {
  COLUMNS,
  GENDERS,
  PRESENTATIONS,
  TYPES,
  rowKey,
  slugify,
  type CatalogRow,
} from "@/lib/catalog-rows";
import {
  CatalogConflictError,
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  presignImageUpload,
  publicUrl,
  readCatalog,
  s3Enabled,
  writeCatalog,
} from "@/lib/s3";

// ---------------------------------------------------------------- session

export type LoginState = { error: string; usuario: string } | null;

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const usuario = String(form.get("usuario") ?? "").slice(0, 100);
  const user = checkCredentials(usuario, String(form.get("clave") ?? ""));
  if (!user) {
    await new Promise((r) => setTimeout(r, 800)); // slows down password guessing
    return { error: "Usuario o clave incorrectos.", usuario };
  }
  await startSession(user);
  redirect("/admin");
}

export async function logout() {
  await endSession();
  redirect("/admin/login");
}

// ---------------------------------------------------------------- photos

export type UploadTicket = { url: string; fields: Record<string, string>; publicUrl: string };

/** Signed form that lets the browser upload one photo straight to S3 (valid 5 minutes). */
export async function createUploadUrl(input: {
  product: string;
  contentType: string;
  size: number;
}): Promise<UploadTicket | { error: string }> {
  await requireOperator();
  if (!s3Enabled()) return { error: "S3 no está configurado." };

  const ext = IMAGE_TYPES[input.contentType];
  if (!ext) return { error: "Formato no permitido. Usa PNG, JPG o WebP." };
  if (!(input.size > 0 && input.size <= MAX_IMAGE_BYTES)) return { error: "La foto debe pesar menos de 8 MB." };

  const folder = slugify(input.product) || "sin-nombre";
  const key = `productos/${folder}/${Date.now()}-${randomBytes(4).toString("hex")}.${ext}`;
  const { url, fields } = await presignImageUpload(key, input.contentType);
  return { url, fields, publicUrl: publicUrl(key) };
}

// ---------------------------------------------------------------- orders

const isState = (v: unknown): v is OrderState => (ORDER_STATES as readonly unknown[]).includes(v);

/** Cambia el estado de un pedido si nadie lo cambió desde que el operador lo vio (`previo`). */
export async function changeOrderState(
  id: string,
  previo: OrderState,
  estado: OrderState,
): Promise<StateChange | { status: "error"; error: string }> {
  const operator = await requireOperator();
  if (!ordersEnabled()) return { status: "error", error: "La tabla de pedidos no está configurada." };
  if (!/^VQ-\d{6}-[A-Z0-9]{4}$/.test(String(id)) || !isState(previo) || !isState(estado)) {
    return { status: "error", error: "Datos no válidos." };
  }
  return setOrderState(id, previo, estado, operator);
}

// ---------------------------------------------------------------- catalog rows

export type SaveResult = { ok: true; rows: CatalogRow[] } | { ok: false; error: string };

/**
 * Creates (`originalKey` null) or updates a presentation row.
 * Concurrent saves are safe: the write only succeeds if nobody changed the catalog in between,
 * otherwise it re-reads and applies the change again.
 */
export async function saveRow(originalKey: string | null, input: CatalogRow): Promise<SaveResult> {
  const operator = await requireOperator();
  if (!s3Enabled()) return { ok: false, error: "S3 no está configurado." };

  const checked = validate(input);
  if (typeof checked === "string") return { ok: false, error: checked };
  const row: CatalogRow = { ...checked, actualizado_por: operator, actualizado: new Date().toISOString() };
  const newKey = rowKey(row);

  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readCatalog();
    if (!current) return { ok: false, error: "El catálogo aún no existe en S3. Ejecuta la migración (pnpm migrar)." };

    const rows = [...current.data.rows];
    const index = originalKey ? rows.findIndex((r) => rowKey(r) === originalKey) : -1;
    if (originalKey && index < 0) {
      return { ok: false, error: "Esta presentación fue modificada o borrada por otra persona. Recarga la página." };
    }
    const clash = rows.findIndex((r) => rowKey(r) === newKey);
    if (clash >= 0 && clash !== index) {
      return { ok: false, error: "Ya existe una presentación con ese id, presentación y ml." };
    }
    if (index >= 0) rows[index] = row;
    else rows.push(row);

    try {
      await writeCatalog({ rows, updatedAt: row.actualizado!, updatedBy: operator }, current.etag);
      updateTag("catalog");
      return { ok: true, rows };
    } catch (error) {
      if (!(error instanceof CatalogConflictError)) throw error;
    }
  }
  return { ok: false, error: "Otra persona está guardando cambios. Intenta de nuevo en unos segundos." };
}

const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
const digits = (v: unknown) => String(v ?? "").replace(/\.0+$/, "").replace(/[^\d]/g, "").slice(0, 9);

function validate(input: CatalogRow): Omit<CatalogRow, "actualizado_por" | "actualizado"> | string {
  const row = Object.fromEntries(COLUMNS.map((c) => [c, clean(input?.[c])])) as Record<(typeof COLUMNS)[number], string>;

  row.nombre = row.nombre.slice(0, 120);
  if (!row.nombre) return "El nombre es obligatorio.";
  row.id = slugify(row.id || row.nombre);
  row.casa ||= "Línea árabe";
  if (!(GENDERS as readonly string[]).includes(row.para)) return "«Para» debe ser Dama, Hombre o Unisex.";
  if (!(TYPES as readonly string[]).includes(row.tipo)) return "«Tipo» debe ser Perfume o Kit.";
  if (!(PRESENTATIONS as readonly string[]).includes(row.presentacion)) return "Presentación no válida.";
  row.ml = digits(row.ml);
  row.costo = digits(row.costo);
  row.precio = digits(row.precio);
  if (!Number(row.precio)) return "El precio de venta es obligatorio.";
  row.nuevo = row.nuevo === "SI" ? "SI" : "NO";
  row.activo = row.activo === "SI" ? "SI" : "NO";

  const s3Base = (process.env.S3_PUBLIC_URL ?? "").replace(/\/+$/, "") + "/";
  const okPhoto = !row.foto || row.foto.startsWith("/products/") || (s3Base.length > 1 && row.foto.startsWith(s3Base));
  if (!okPhoto) return "La foto debe subirse desde este panel.";
  return row;
}
