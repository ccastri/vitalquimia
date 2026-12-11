// Pedidos en DynamoDB (tabla PEDIDOS_TABLE, creada en ../infra/dynamodb.tf).
// Credenciales: las mismas de S3 (rol OIDC en Vercel, perfil SSO en local).
//
// Concurrencia:
// - Cada pedido es un ítem propio escrito con `attribute_not_exists(id)`: pedidos simultáneos de
//   clientes distintos nunca se pisan (no hay contador ni stock compartido).
// - Reenvío del mismo checkout (doble clic, reintento con mala señal): el navegador manda un `intento`
//   (UUID). Pedido y marca "intento#<uuid>" se escriben en una sola transacción; si la marca ya existe,
//   se devuelve el pedido original en vez de crear otro.
// - Cambio de estado en /admin: bloqueo optimista; solo se aplica si el estado sigue siendo el que vio
//   el operador. Cada cambio se agrega a `historial` (estado, quién, cuándo) en la misma escritura.
import "server-only";
import { randomInt } from "node:crypto";
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  TransactionCanceledException,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { awsClientConfig } from "./aws";
import { CLOSED_STATES, EDITABLE_STATES, type LogEntry, type Order, type OrderState, type Shipment } from "./orders-shared";
import type { OrderData } from "./order-input";
import { getStock, stockKey } from "./stock";
import { diffUnits, orderUnits, STOCK_HELD, stockTransition, type Shortage, type StockUnit } from "./stock-shared";

const table = () => process.env.PEDIDOS_TABLE ?? "";

/** True cuando la tabla de pedidos está configurada. */
export const ordersEnabled = () => Boolean(process.env.PEDIDOS_TABLE);

let client: DynamoDBDocumentClient | undefined;
const db = () =>
  (client ??= DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig("vitalquimia-pedidos")), {
    marshallOptions: { removeUndefinedValues: true },
  }));

// Sin 0/O, 1/I/L: el número se dicta por teléfono y WhatsApp.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const ATTEMPT_TTL_SECONDS = 24 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "VQ-261209-7KQ3": fecha de Colombia + 4 caracteres al azar. */
function newOrderId(now: Date) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .replaceAll("-", "");
  const code = Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `VQ-${date}-${code}`;
}

const conditionFailed = (error: TransactionCanceledException, index: number) =>
  error.CancellationReasons?.[index]?.Code === "ConditionalCheckFailed";

/**
 * Guarda un pedido nuevo con un número único y devuelve su número.
 * Con el mismo `intento` (UUID del navegador) devuelve siempre el mismo pedido, sin duplicarlo.
 */
export async function createOrder(
  data: Omit<Order, "id" | "tipo" | "creado" | "estado" | "historial">,
  intento: string,
  /** Quién lo registra: "cliente" (checkout) o el operador que lo crea a mano. */
  por = "cliente",
): Promise<{ id: string; repetido: boolean; order?: Order }> {
  if (!UUID.test(intento)) throw new Error("Intento de pedido no válido.");
  const markerKey = `intento#${intento.toLowerCase()}`;

  for (let attempt = 0; attempt < 5; attempt++) {
    const now = new Date();
    const creado = now.toISOString();
    const order: Order = {
      ...data,
      id: newOrderId(now),
      tipo: "pedido",
      creado,
      estado: "nuevo",
      historial: [{ estado: "nuevo", por, en: creado }],
    };
    try {
      await db().send(
        new TransactWriteCommand({
          TransactItems: [
            { Put: { TableName: table(), Item: order, ConditionExpression: "attribute_not_exists(id)" } },
            {
              Put: {
                TableName: table(),
                Item: { id: markerKey, pedido: order.id, expira: Math.floor(now.getTime() / 1000) + ATTEMPT_TTL_SECONDS },
                ConditionExpression: "attribute_not_exists(id)",
              },
            },
          ],
        }),
      );
      return { id: order.id, repetido: false, order };
    } catch (error) {
      if (!(error instanceof TransactionCanceledException)) throw error;
      if (conditionFailed(error, 1)) {
        // Este envío ya se registró: devolvemos el pedido original.
        const res = await db().send(new GetCommand({ TableName: table(), Key: { id: markerKey }, ConsistentRead: true }));
        const existing = res.Item?.pedido;
        if (typeof existing === "string") return { id: existing, repetido: true };
        throw new Error("El intento ya existe pero no tiene pedido asociado.");
      }
      if (conditionFailed(error, 0)) continue; // número repetido (muy raro): se genera otro
      throw error; // conflicto de transacción u otra causa: el checkout sigue por WhatsApp
    }
  }
  throw new Error("No se pudo generar un número de pedido único.");
}

/** Comprueba que la tabla responde y que el rol puede consultarla (página de estado). */
export async function checkOrdersTable(): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  try {
    const res = await db().send(
      new QueryCommand({
        TableName: table(),
        IndexName: "por_fecha",
        KeyConditionExpression: "tipo = :t",
        ExpressionAttributeValues: { ":t": "pedido" },
        Select: "COUNT",
      }),
    );
    return { ok: true, total: res.Count ?? 0 };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Pedidos más recientes primero. */
export async function listOrders(limit = 300): Promise<Order[]> {
  return (await listOrdersPage(limit)).orders;
}

/** Posición para seguir leyendo pedidos más antiguos (llave del índice, en base64url). */
const encodeCursor = (key: Record<string, unknown>) => Buffer.from(JSON.stringify(key)).toString("base64url");
function decodeCursor(cursor: string): Record<string, unknown> | undefined {
  try {
    const key = JSON.parse(Buffer.from(cursor, "base64url").toString()) as Record<string, unknown>;
    const ok = Object.keys(key).every((k) => ["id", "tipo", "creado"].includes(k) && typeof key[k] === "string");
    return ok && key.tipo === "pedido" ? key : undefined;
  } catch {
    return undefined;
  }
}

/** Una página de pedidos (más recientes primero) y el cursor de la siguiente, si hay más. */
export async function listOrdersPage(limit = 300, cursor?: string): Promise<{ orders: Order[]; next: string | null }> {
  const orders: Order[] = [];
  let start: Record<string, unknown> | undefined = cursor ? decodeCursor(cursor) : undefined;
  if (cursor && !start) throw new Error("Cursor no válido.");
  do {
    const res = await db().send(
      new QueryCommand({
        TableName: table(),
        IndexName: "por_fecha",
        KeyConditionExpression: "tipo = :t",
        ExpressionAttributeValues: { ":t": "pedido" },
        ScanIndexForward: false,
        Limit: limit - orders.length,
        ExclusiveStartKey: start,
      }),
    );
    orders.push(...((res.Items ?? []) as Order[]));
    start = res.LastEvaluatedKey;
  } while (start && orders.length < limit);
  return { orders, next: start ? encodeCursor(start) : null };
}

/** Un cambio de stock hecho junto con un pedido: para el historial, la tienda, Meta y los avisos. */
export type StockChange = { sku: string; nombre: string; delta: number; saldo: number };

export type StateChange =
  | { status: "ok"; order: Order; stock?: StockChange[] }
  | { status: "conflict"; order: Order } // otro operador lo cambió antes: `order` es el estado actual
  | { status: "missing" }
  | { status: "sin_stock"; faltantes: Shortage[] }; // no alcanzan las unidades: el pedido no cambió

/** "Khamrah (100 ml · Caja)" por SKU, desde las líneas del pedido. */
const namesOf = (items: Order["items"]) => new Map(items.map((i) => [`${i.slug}/${i.varianteId}`, `${i.nombre} (${i.variante})`]));

/** Actualización atómica de un SKU dentro de una transacción. Salidas: exige que alcancen las unidades. */
function stockUpdate(sku: string, delta: number, por: string, now: string) {
  return {
    Update: {
      TableName: table(),
      Key: { id: stockKey(sku) },
      UpdateExpression: "SET actualizado = :now, actualizadoPor = :por ADD unidades :d",
      ConditionExpression: delta < 0 ? "unidades >= :need" : "attribute_exists(unidades)",
      ExpressionAttributeValues: { ":now": now, ":por": por, ":d": delta, ...(delta < 0 ? { ":need": -delta } : {}) },
    },
  };
}

/** Faltantes (con las unidades actuales) entre los cambios que sacan stock. */
async function shortages(changes: { sku: string; delta: number }[], names: Map<string, string>): Promise<Shortage[]> {
  const out = changes.filter((c) => c.delta < 0);
  const now = await getStock(out.map((c) => c.sku));
  return out
    .filter((c) => now.has(c.sku) && now.get(c.sku)! < -c.delta)
    .map((c) => ({ sku: c.sku, nombre: names.get(c.sku) ?? c.sku, pedidas: -c.delta, quedan: Math.max(0, now.get(c.sku)!) }));
}

async function withBalances(changes: { sku: string; delta: number }[], names: Map<string, string>): Promise<StockChange[]> {
  if (!changes.length) return [];
  const now = await getStock(changes.map((c) => c.sku));
  return changes.map((c) => ({ sku: c.sku, nombre: names.get(c.sku) ?? c.sku, delta: c.delta, saldo: now.get(c.sku) ?? 0 }));
}

/**
 * Cambia el estado y, si es una confirmación o una devolución (spec 002), mueve el stock **en la misma
 * transacción**: confirmar descuenta las unidades de los SKU controlados (falla si no alcanzan); pasar de venta
 * a cancelado / sin respuesta devuelve exactamente lo que el pedido descontó.
 */
export async function setOrderState(
  id: string,
  previo: OrderState,
  estado: OrderState,
  operator: string,
  envio?: Shipment,
): Promise<StateChange> {
  const current = await getOrder(id);
  if (!current) return { status: "missing" };
  const move = stockTransition(previo, estado, Boolean(current.stock));
  if (!move) return updateStateOnly(id, previo, estado, operator, envio);
  if (current.estado !== previo) return { status: "conflict", order: current };

  const names = namesOf(current.items);
  let changes: { sku: string; delta: number }[];
  let held: StockUnit[] | null;
  if (move === "descontar") {
    const units = orderUnits(current.items);
    const controlled = await getStock([...units.keys()]);
    changes = [...units].filter(([sku]) => controlled.has(sku)).map(([sku, q]) => ({ sku, delta: -q }));
    const short = changes
      .filter((c) => controlled.get(c.sku)! < -c.delta)
      .map((c) => ({ sku: c.sku, nombre: names.get(c.sku) ?? c.sku, pedidas: -c.delta, quedan: Math.max(0, controlled.get(c.sku)!) }));
    if (short.length) return { status: "sin_stock", faltantes: short };
    held = changes.map((c) => ({ sku: c.sku, cantidad: -c.delta }));
  } else {
    const before = current.stock ?? [];
    const controlled = await getStock(before.map((h) => h.sku));
    // Un SKU que dejó de estar controlado no recibe devolución (se vende sin límite).
    changes = before.filter((h) => controlled.has(h.sku)).map((h) => ({ sku: h.sku, delta: h.cantidad }));
    held = null;
  }

  const now = new Date().toISOString();
  const version = current.version;
  const orderUpdate = {
    Update: {
      TableName: table(),
      Key: { id },
      UpdateExpression:
        "SET estado = :e, actualizado = :a, actualizadoPor = :o, historial = list_append(if_not_exists(historial, :vacio), :h)" +
        (envio ? ", envio = :envio" : "") +
        (held ? ", stock = :stock" : "") +
        " ADD version :uno" +
        (held ? "" : " REMOVE stock"),
      ConditionExpression:
        `tipo = :t AND estado = :p AND ${version ? "version = :v" : "attribute_not_exists(version)"} AND ` +
        (held ? "attribute_not_exists(stock)" : "attribute_exists(stock)"),
      ExpressionAttributeValues: {
        ":e": estado,
        ":p": previo,
        ":t": "pedido",
        ":a": now,
        ":o": operator,
        ":vacio": [],
        ":uno": 1,
        ":h": [{ estado, por: operator, en: now }],
        ...(envio ? { ":envio": envio } : {}),
        ...(held ? { ":stock": held } : {}),
        ...(version ? { ":v": version } : {}),
      },
    },
  };

  try {
    await db().send(new TransactWriteCommand({ TransactItems: [orderUpdate, ...changes.map((c) => stockUpdate(c.sku, c.delta, operator, now))] }));
  } catch (error) {
    if (!(error instanceof TransactionCanceledException)) throw error;
    if (conditionFailed(error, 0)) {
      const latest = await getOrder(id);
      return latest ? { status: "conflict", order: latest } : { status: "missing" };
    }
    const short = await shortages(changes, names);
    if (short.length) return { status: "sin_stock", faltantes: short };
    // Otro cambio de stock al mismo tiempo (p. ej. alguien quitó el control): se informa como conflicto.
    const latest = await getOrder(id);
    return latest ? { status: "conflict", order: latest } : { status: "missing" };
  }
  const order = await getOrder(id);
  if (!order) return { status: "missing" };
  return { status: "ok", order, stock: await withBalances(changes, names) };
}


/**
 * Cambio de estado sin movimiento de stock: solo si sigue siendo `previo` (el que vio el operador), y agrega
 * el cambio al historial en la misma escritura (no puede quedar un estado sin su registro).
 */
async function updateStateOnly(
  id: string,
  previo: OrderState,
  estado: OrderState,
  operator: string,
  envio?: Shipment,
): Promise<StateChange> {
  const now = new Date().toISOString();
  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id },
        UpdateExpression:
          "SET estado = :e, actualizado = :a, actualizadoPor = :o, historial = list_append(if_not_exists(historial, :vacio), :h)" +
          (envio ? ", envio = :envio" : "") +
          " ADD version :uno",
        ConditionExpression: "tipo = :t AND estado = :p",
        ExpressionAttributeValues: {
          ":e": estado,
          ":p": previo,
          ":t": "pedido",
          ":a": now,
          ":o": operator,
          ":vacio": [],
          ":uno": 1,
          ":h": [{ estado, por: operator, en: now }],
          ...(envio ? { ":envio": envio } : {}),
        },
        ReturnValues: "ALL_NEW",
        ReturnValuesOnConditionCheckFailure: "ALL_OLD",
      }),
    );
    return { status: "ok", order: res.Attributes as Order };
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    const current = error.Item ? (await db().send(new GetCommand({ TableName: table(), Key: { id }, ConsistentRead: true }))).Item : undefined;
    return current?.tipo === "pedido" ? { status: "conflict", order: current as Order } : { status: "missing" };
  }
}

/** Un pedido por número (hoja de empaque, ediciones). */
export async function getOrder(id: string): Promise<Order | null> {
  const res = await db().send(new GetCommand({ TableName: table(), Key: { id }, ConsistentRead: true }));
  return res.Item?.tipo === "pedido" ? (res.Item as Order) : null;
}

/** Agrega una nota interna. No compite con otros cambios: solo agrega al final de la bitácora. */
export async function addOrderNote(id: string, texto: string, operator: string): Promise<Order | null> {
  const entry: LogEntry = { tipo: "nota", texto, por: operator, en: new Date().toISOString() };
  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id },
        UpdateExpression: "SET bitacora = list_append(if_not_exists(bitacora, :vacio), :n)",
        ConditionExpression: "tipo = :t",
        ExpressionAttributeValues: { ":t": "pedido", ":vacio": [], ":n": [entry] },
        ReturnValues: "ALL_NEW",
      }),
    );
    return res.Attributes as Order;
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return null;
    throw error;
  }
}

export type OrderEdit =
  | { status: "ok"; order: Order; stock?: StockChange[] }
  | { status: "conflict"; order: Order }
  | { status: "missing" }
  | { status: "locked" }
  | { status: "sin_stock"; faltantes: Shortage[] };

/**
 * Reemplaza productos, entrega y pago si el pedido sigue en un estado editable y nadie lo cambió desde
 * que el operador lo abrió (`version`). Deja la edición resumida en la bitácora.
 */
export async function updateOrderData(
  id: string,
  version: number,
  data: OrderData,
  operator: string,
  resumen: string,
): Promise<OrderEdit> {
  const now = new Date().toISOString();
  const states = Object.fromEntries(EDITABLE_STATES.map((s, i) => [`:s${i}`, s]));

  // Pedido con stock descontado (confirmado): el stock se ajusta por la diferencia en la misma transacción (spec 002, CA-6).
  const current = await getOrder(id);
  if (current?.stock && STOCK_HELD.includes(current.estado)) {
    return updateHeldOrder(current, version, data, operator, resumen, now, states);
  }

  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id },
        UpdateExpression:
          "SET cliente = :c, #items = :i, subtotal = :st, envioGratis = :eg, pago = :pg, actualizado = :a, actualizadoPor = :o, " +
          "bitacora = list_append(if_not_exists(bitacora, :vacio), :n) ADD version :uno",
        ConditionExpression: `tipo = :t AND estado IN (${Object.keys(states).join(", ")}) AND (${
          version ? "version = :v" : "attribute_not_exists(version)"
        })`,
        // "items" es palabra reservada de DynamoDB: va con alias.
        ExpressionAttributeNames: { "#items": "items" },
        ExpressionAttributeValues: {
          ":t": "pedido",
          ":c": data.cliente,
          ":i": data.items,
          ":st": data.subtotal,
          ":eg": data.envioGratis,
          ":pg": data.pago,
          ":a": now,
          ":o": operator,
          ":vacio": [],
          ":uno": 1,
          ":n": [{ tipo: "edicion", texto: resumen, por: operator, en: now } satisfies LogEntry],
          ...states,
          ...(version ? { ":v": version } : {}),
        },
        ReturnValues: "ALL_NEW",
      }),
    );
    return { status: "ok", order: res.Attributes as Order };
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    const current = await getOrder(id);
    if (!current) return { status: "missing" };
    if (!EDITABLE_STATES.includes(current.estado)) return { status: "locked" };
    return { status: "conflict", order: current };
  }
}

async function updateHeldOrder(
  current: Order,
  version: number,
  data: OrderData,
  operator: string,
  resumen: string,
  now: string,
  states: Record<string, OrderState>,
): Promise<OrderEdit> {
  const held = current.stock ?? [];
  const next = orderUnits(data.items);
  const controlled = await getStock([...next.keys(), ...held.map((h) => h.sku)]);
  const { changes, after } = diffUnits(held, next, new Set(controlled.keys()));
  const names = new Map([...namesOf(current.items), ...namesOf(data.items)]);
  const short = changes
    .filter((c) => c.delta < 0 && controlled.get(c.sku)! < -c.delta)
    .map((c) => ({ sku: c.sku, nombre: names.get(c.sku) ?? c.sku, pedidas: -c.delta, quedan: Math.max(0, controlled.get(c.sku)!) }));
  if (short.length) return { status: "sin_stock", faltantes: short };

  const orderUpdate = {
    Update: {
      TableName: table(),
      Key: { id: current.id },
      UpdateExpression:
        "SET cliente = :c, #items = :i, subtotal = :st, envioGratis = :eg, pago = :pg, actualizado = :a, actualizadoPor = :o, " +
        "stock = :stock, bitacora = list_append(if_not_exists(bitacora, :vacio), :n) ADD version :uno",
      ConditionExpression: `tipo = :t AND estado IN (${Object.keys(states).join(", ")}) AND attribute_exists(stock) AND (${
        version ? "version = :v" : "attribute_not_exists(version)"
      })`,
      ExpressionAttributeNames: { "#items": "items" },
      ExpressionAttributeValues: {
        ":t": "pedido",
        ":c": data.cliente,
        ":i": data.items,
        ":st": data.subtotal,
        ":eg": data.envioGratis,
        ":pg": data.pago,
        ":a": now,
        ":o": operator,
        ":vacio": [],
        ":uno": 1,
        ":stock": after,
        ":n": [{ tipo: "edicion", texto: resumen, por: operator, en: now } satisfies LogEntry],
        ...states,
        ...(version ? { ":v": version } : {}),
      },
    },
  };
  try {
    await db().send(new TransactWriteCommand({ TransactItems: [orderUpdate, ...changes.map((c) => stockUpdate(c.sku, c.delta, operator, now))] }));
  } catch (error) {
    if (!(error instanceof TransactionCanceledException)) throw error;
    const latest = await getOrder(current.id);
    if (!latest) return { status: "missing" };
    if (!conditionFailed(error, 0)) {
      const again = await shortages(changes, names);
      if (again.length) return { status: "sin_stock", faltantes: again };
    }
    if (!EDITABLE_STATES.includes(latest.estado)) return { status: "locked" };
    return { status: "conflict", order: latest };
  }
  const order = await getOrder(current.id);
  return order ? { status: "ok", order, stock: await withBalances(changes, names) } : { status: "missing" };
}

/** Pedidos creados desde `desde` (ISO), del más reciente al más antiguo. Para el resumen y la exportación. */
export async function listOrdersSince(desde: string, max = 5000): Promise<Order[]> {
  const orders: Order[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const res = await db().send(
      new QueryCommand({
        TableName: table(),
        IndexName: "por_fecha",
        KeyConditionExpression: "tipo = :t AND creado >= :d",
        ExpressionAttributeValues: { ":t": "pedido", ":d": desde },
        ScanIndexForward: false,
        ExclusiveStartKey: start,
      }),
    );
    orders.push(...((res.Items ?? []) as Order[]));
    start = res.LastEvaluatedKey;
  } while (start && orders.length < max);
  return orders;
}

/** Pedidos creados antes de `antes` (ISO), del más antiguo al más reciente. Para la conservación de datos. */
export async function listOrdersBefore(antes: string, max = 500): Promise<Order[]> {
  const orders: Order[] = [];
  let start: Record<string, unknown> | undefined;
  do {
    const res = await db().send(
      new QueryCommand({
        TableName: table(),
        IndexName: "por_fecha",
        KeyConditionExpression: "tipo = :t AND creado < :d",
        ExpressionAttributeValues: { ":t": "pedido", ":d": antes },
        ExclusiveStartKey: start,
      }),
    );
    orders.push(...((res.Items ?? []) as Order[]));
    start = res.LastEvaluatedKey;
  } while (start && orders.length < max);
  return orders;
}

/**
 * Borra los datos personales de un pedido y conserva lo necesario para las cuentas: número, fechas,
 * productos, totales, estado, ciudad y departamento. Las notas internas se vacían (pueden tener datos
 * del cliente). No se puede deshacer.
 */
export async function anonymizeOrder(order: Order, por: string, motivo: string): Promise<boolean> {
  if (order.anonimizado) return false;
  const now = new Date().toISOString();
  const cliente = { ...order.cliente, nombre: "Cliente anonimizado", celular: "", direccion: "", barrio: "", notas: "" };
  const bitacora: LogEntry[] = [
    ...(order.bitacora ?? []).map((b) => (b.tipo === "nota" ? { ...b, texto: "(nota borrada con los datos del cliente)" } : { ...b, texto: "(detalle borrado con los datos del cliente)" })),
    { tipo: "edicion", texto: `Datos personales borrados: ${motivo}.`, por, en: now },
  ];
  try {
    await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id: order.id },
        UpdateExpression:
          "SET cliente = :c, bitacora = :b, anonimizado = :a ADD version :uno" +
          (order.atribucion ? " REMOVE atribucion.ip, atribucion.ua, atribucion.fbp, atribucion.fbc, atribucion.fbclid" : ""),
        ConditionExpression: "tipo = :t AND attribute_not_exists(anonimizado)",
        ExpressionAttributeValues: { ":t": "pedido", ":c": cliente, ":b": bitacora, ":a": now, ":uno": 1 },
      }),
    );
    return true;
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return false;
    throw error;
  }
}

/**
 * Marca que la compra de este pedido ya se envió a Meta. Devuelve false si ya estaba marcada
 * (p. ej. se confirmó, pasó a "sin respuesta" y se volvió a confirmar): así no se cuenta dos veces.
 */
export async function markMetaPurchase(id: string): Promise<boolean> {
  try {
    await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id },
        UpdateExpression: "SET metaCompra = :a",
        ConditionExpression: "tipo = :t AND attribute_not_exists(metaCompra)",
        ExpressionAttributeValues: { ":t": "pedido", ":a": new Date().toISOString() },
      }),
    );
    return true;
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return false;
    throw error;
  }
}

/** Días que se conservan los datos personales de pedidos cerrados (RETENCION_DIAS, por defecto 2 años). */
export const retentionDays = () => Math.max(90, Number(process.env.RETENCION_DIAS) || 730);

/** Anonimiza los pedidos cerrados más viejos que el plazo. Devuelve cuántos procesó. */
export async function applyRetention(): Promise<{ revisados: number; anonimizados: number }> {
  const cutoff = new Date(Date.now() - retentionDays() * 86_400_000).toISOString();
  const old = await listOrdersBefore(cutoff);
  let anonimizados = 0;
  for (const o of old) {
    if (o.anonimizado || !CLOSED_STATES.includes(o.estado)) continue;
    if (await anonymizeOrder(o, "sistema", `plazo de conservación de ${retentionDays()} días`)) anonimizados++;
  }
  return { revisados: old.length, anonimizados };
}
