"use server";

import { randomBytes } from "node:crypto";
import { updateTag } from "next/cache";
import { syncMetaCatalogLater } from "@/lib/meta-catalog";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { sendPurchaseEvent } from "@/lib/meta-capi";
import { afterStockChange, shortageMessage } from "@/lib/stock-effects";
import { STOCK_HELD } from "@/lib/stock-shared";
import { checkCredentials, endSession, requireOperator, requireOperatorInfo, startSession } from "@/lib/admin-session";
import { clearFailures, lockedMinutes, recordFailure } from "@/lib/login-guard";
import { notifyEnabled, sendTelegram } from "@/lib/notify";
import { buildOrderData, cleanText, type OrderData, type OrderInput } from "@/lib/order-input";
import {
  addOrderNote,
  anonymizeOrder,
  createOrder,
  getOrder,
  listOrders,
  listOrdersPage,
  listOrdersSince,
  markMetaPurchase,
  ordersEnabled,
  setOrderState,
  updateOrderData,
  type OrderEdit,
  type StateChange,
} from "@/lib/orders";
import { CARRIERS, ORDER_STATES, type Order, type OrderState, type Shipment } from "@/lib/orders-shared";
import { formatPrice } from "@/lib/site";
import { describeRowChange, logCatalogChange, rowLabel } from "@/lib/catalog-log";
import { rowKey, slugify, type CatalogRow } from "@/lib/catalog-rows";
import { validateRow } from "@/lib/catalog-validate";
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
  const name = usuario.trim().toLowerCase();
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";

  const locked = await lockedMinutes(name, ip);
  if (locked > 0) {
    return { error: `Demasiados intentos fallidos. Espera ${locked} min y vuelve a intentar.`, usuario };
  }
  const user = checkCredentials(usuario, String(form.get("clave") ?? ""));
  if (!user) {
    await recordFailure(name, ip);
    await new Promise((r) => setTimeout(r, 800)); // slows down password guessing
    return { error: "Usuario o clave incorrectos.", usuario };
  }
  await clearFailures(user);
  await startSession(user);
  redirect("/admin/pedidos");
}

export async function logout() {
  await endSession();
  redirect("/admin/login");
}

const ADMIN_ONLY = "Solo un administrador puede cambiar el catálogo.";

// ---------------------------------------------------------------- photos

export type UploadTicket = { url: string; fields: Record<string, string>; publicUrl: string };

/** Signed form that lets the browser upload one photo straight to S3 (valid 5 minutes). */
export async function createUploadUrl(input: {
  product: string;
  contentType: string;
  size: number;
}): Promise<UploadTicket | { error: string }> {
  if ((await requireOperatorInfo()).role !== "admin") return { error: ADMIN_ONLY };
  if (!s3Enabled()) return { error: "S3 no está configurado." };

  const ext = IMAGE_TYPES[input.contentType];
  if (!ext) return { error: "Formato no permitido. Usa PNG, JPG o WebP." };
  if (!(input.size > 0 && input.size <= MAX_IMAGE_BYTES)) return { error: "La foto debe pesar menos de 8 MB." };

  // Carpeta corta y solo con [a-z0-9-]: la URL no se rompe ni se acerca a límites de largo.
  const folder = slugify(input.product).slice(0, 60).replace(/-+$/, "") || "sin-nombre";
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
  envio?: Shipment,
): Promise<Exclude<StateChange, { status: "sin_stock" }> | { status: "error"; error: string }> {
  const operator = await requireOperator();
  if (!ordersEnabled()) return { status: "error", error: "La tabla de pedidos no está configurada." };
  if (!isOrderId(id) || !isState(previo) || !isState(estado)) {
    return { status: "error", error: "Datos no válidos." };
  }
  let shipment: Shipment | undefined;
  if (estado === "enviado" && envio) {
    const transportadora = cleanText(envio.transportadora, 40);
    if (!(CARRIERS as readonly string[]).includes(transportadora)) return { status: "error", error: "Elige la transportadora." };
    shipment = { transportadora, guia: cleanText(envio.guia, 60) };
  }
  const result = await setOrderState(id, previo, estado, operator, shipment);
  if (result.status === "sin_stock") {
    return { status: "error", error: `No se confirmó: ${shortageMessage(result.faltantes)} Edita el pedido o registra la entrada en Inventario.` };
  }
  if (result.status === "ok") {
    // Stock: historial, tienda y Meta si algo se agotó, aviso de stock bajo (spec 002).
    afterStockChange(result.stock, result.stock?.some((c) => c.delta < 0) ? "venta" : "devolucion", id, operator);
    // Venta confirmada: se reporta a Meta (API de Conversiones) una sola vez por pedido.
    if (estado === "confirmado") {
      const order = result.order;
      after(() => sendPurchaseEvent(order, markMetaPurchase));
    }
  }
  return result;
}

const isOrderId = (id: unknown) => /^VQ-\d{6}-[A-Z0-9]{4}$/.test(String(id));

/** Nota interna del equipo sobre un pedido ("llamar después de las 5", "pidió 100 ml"). */
export async function addNote(id: string, texto: string): Promise<{ ok: true; order: Order } | { ok: false; error: string }> {
  const operator = await requireOperator();
  if (!ordersEnabled() || !isOrderId(id)) return { ok: false, error: "Datos no válidos." };
  const clean = String(texto ?? "").trim().slice(0, 1000);
  if (!clean) return { ok: false, error: "Escribe la nota." };
  const order = await addOrderNote(id, clean, operator);
  return order ? { ok: true, order } : { ok: false, error: "El pedido ya no existe." };
}

/**
 * Derecho de supresión (Ley 1581): borra los datos personales de TODOS los pedidos con el mismo celular
 * que este. Se conservan productos, totales y fechas para las cuentas. No se puede deshacer.
 */
export async function eraseCustomer(id: string): Promise<{ ok: true; orders: number } | { ok: false; error: string }> {
  const op = await requireOperatorInfo();
  if (op.role !== "admin") return { ok: false, error: "Solo un administrador puede borrar datos de clientes." };
  if (!ordersEnabled() || !isOrderId(id)) return { ok: false, error: "Datos no válidos." };
  const order = await getOrder(id);
  if (!order) return { ok: false, error: "El pedido ya no existe." };
  if (order.anonimizado) return { ok: false, error: "Este pedido ya no tiene datos personales." };
  const phone = order.cliente.celular;
  const all = phone ? (await listOrdersSince("2000-01-01T00:00:00.000Z")).filter((o) => o.cliente.celular === phone) : [order];
  let n = 0;
  for (const o of all) if (await anonymizeOrder(o, op.name, "solicitud del cliente")) n++;
  return { ok: true, orders: n };
}

/** Cambia productos, entrega o pago de un pedido aún no despachado. */
export async function editOrder(
  id: string,
  version: number,
  input: OrderInput,
): Promise<Exclude<OrderEdit, { status: "sin_stock" }> | { status: "error"; error: string }> {
  const operator = await requireOperator();
  if (!ordersEnabled() || !isOrderId(id)) return { status: "error", error: "Datos no válidos." };
  const before = await getOrder(id);
  if (!before) return { status: "missing" };
  const data = await buildOrderData(input, before.items, STOCK_HELD.includes(before.estado) ? before.stock : undefined);
  if ("error" in data) return { status: "error", error: data.error };
  const resumen = describeEdit(before, data);
  if (!resumen) return { status: "error", error: "No hay cambios para guardar." };
  const result = await updateOrderData(id, Number(version) || 0, data, operator, resumen);
  if (result.status === "sin_stock") return { status: "error", error: `No se guardó: ${shortageMessage(result.faltantes)}` };
  if (result.status === "ok") afterStockChange(result.stock, "edicion", id, operator);
  return result;
}

/** "Productos: 2 × Khamrah (antes 1) · Dirección: Cra 5 # 10-20 → Cl 8 # 3-1" */
function describeEdit(before: Order, after: OrderData): string {
  const parts: string[] = [];
  const key = (i: { slug: string; varianteId: string }) => `${i.slug}|${i.varianteId}`;
  const old = new Map(before.items.map((i) => [key(i), i]));
  const now = new Map(after.items.map((i) => [key(i), i]));
  const items: string[] = [];
  for (const [k, i] of now) {
    const prev = old.get(k);
    if (!prev) items.push(`+ ${i.cantidad} × ${i.nombre} (${i.variante})`);
    else if (prev.cantidad !== i.cantidad) items.push(`${i.nombre} (${i.variante}): ${prev.cantidad} → ${i.cantidad}`);
  }
  for (const [k, i] of old) if (!now.has(k)) items.push(`− ${i.nombre} (${i.variante})`);
  if (items.length) parts.push(`Productos: ${items.join("; ")}`);
  if (before.subtotal !== after.subtotal) parts.push(`Total: ${formatPrice(before.subtotal)} → ${formatPrice(after.subtotal)}`);
  const labels: Record<string, string> = {
    nombre: "Nombre",
    celular: "Celular",
    departamento: "Departamento",
    ciudad: "Ciudad",
    direccion: "Dirección",
    barrio: "Barrio",
    notas: "Indicaciones",
  };
  for (const [field, label] of Object.entries(labels)) {
    const a = before.cliente[field as keyof Order["cliente"]] ?? "";
    const b = after.cliente[field as keyof Order["cliente"]] ?? "";
    if (a !== b) parts.push(`${label}: ${a || "—"} → ${b || "—"}`);
  }
  if (before.pago !== after.pago) parts.push(`Pago: ${before.pago} → ${after.pago}`);
  return parts.join(" · ");
}

/** Siguiente página de pedidos más antiguos (botón «Cargar pedidos anteriores»). */
export async function loadOlderOrders(cursor: string): Promise<{ ok: true; orders: Order[]; next: string | null } | { ok: false; error: string }> {
  await requireOperator();
  if (!ordersEnabled()) return { ok: false, error: "La tabla de pedidos no está configurada." };
  try {
    return { ok: true, ...(await listOrdersPage(300, String(cursor ?? ""))) };
  } catch (error) {
    console.error("[pedidos] No se pudieron cargar los anteriores:", error);
    return { ok: false, error: "No se pudieron cargar los pedidos anteriores." };
  }
}

/** Pedidos actuales, para que el tablero se refresque solo y muestre lo que cambiaron otros. */
export async function refreshOrders(): Promise<{ ok: true; orders: Order[] } | { ok: false; error: string }> {
  await requireOperator();
  if (!ordersEnabled()) return { ok: false, error: "La tabla de pedidos no está configurada." };
  try {
    return { ok: true, orders: await listOrders() };
  } catch (error) {
    console.error("[pedidos] No se pudieron refrescar:", error);
    return { ok: false, error: "No se pudieron actualizar los pedidos." };
  }
}

/**
 * Registra a mano un pedido que llegó por otro canal (WhatsApp, llamada, Instagram), con las mismas
 * reglas y precios del checkout. `intento` evita duplicarlo si el operador hace doble clic.
 */
export async function createManualOrder(
  input: OrderInput & { intento: string },
): Promise<{ ok: true; order: Order } | { ok: false; error: string }> {
  const operator = await requireOperator();
  if (!ordersEnabled()) return { ok: false, error: "La tabla de pedidos no está configurada." };
  const data = await buildOrderData(input);
  if ("error" in data) return { ok: false, error: data.error };
  try {
    const saved = await createOrder({ ...data, origen: "manual" }, String(input?.intento ?? ""), operator);
    if (saved.order) return { ok: true, order: saved.order };
    return { ok: false, error: `Este pedido ya se había registrado como ${saved.id}.` };
  } catch (error) {
    console.error("[pedidos] No se pudo registrar el pedido manual:", error);
    return { ok: false, error: "No se pudo guardar el pedido. Revisa la página de estado." };
  }
}

/** Envía un aviso de prueba a Telegram (página de estado). */
export async function sendTestNotification(): Promise<{ ok: boolean; text: string }> {
  const operator = await requireOperator();
  if (!notifyEnabled()) return { ok: false, text: "Faltan TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID." };
  try {
    await sendTelegram(`✅ Prueba de avisos de Vitalquimia, enviada por <b>${operator}</b>. Así llegarán los pedidos nuevos.`);
    return { ok: true, text: "Mensaje enviado. Revisa Telegram." };
  } catch (error) {
    return { ok: false, text: error instanceof Error ? error.message : String(error) };
  }
}

// ---------------------------------------------------------------- catalog rows

export type SaveResult = { ok: true; rows: CatalogRow[] } | { ok: false; error: string };

/**
 * Creates (`originalKey` null) or updates a presentation row.
 * Concurrent saves are safe: the write only succeeds if nobody changed the catalog in between,
 * otherwise it re-reads and applies the change again.
 */
export async function saveRow(originalKey: string | null, input: CatalogRow): Promise<SaveResult> {
  const op = await requireOperatorInfo();
  if (op.role !== "admin") return { ok: false, error: ADMIN_ONLY };
  const operator = op.name;
  if (!s3Enabled()) return { ok: false, error: "S3 no está configurado." };

  const checked = validateRow(input);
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
    const before = index >= 0 ? rows[index] : null;
    if (index >= 0) rows[index] = row;
    else rows.push(row);

    try {
      await writeCatalog({ ...current.data, rows, updatedAt: row.actualizado!, updatedBy: operator }, current.etag);
      updateTag("catalog");
      syncMetaCatalogLater();
      await logCatalogChange(operator, rowLabel(row), describeRowChange(before, row));
      return { ok: true, rows };
    } catch (error) {
      if (!(error instanceof CatalogConflictError)) throw error;
    }
  }
  return { ok: false, error: "Otra persona está guardando cambios. Intenta de nuevo en unos segundos." };
}

