// Stock por unidades en DynamoDB (tabla de pedidos). Spec 002, ADR 0007.
//   stock#<sku>   tipo "stock": unidades (sin el campo = sin control: se vende sin límite)
//   mov#…         tipo "movimiento": historial de cada cambio, 2 años (TTL `expira`)
// Los descuentos por pedidos se hacen en orders.ts, en la misma transacción que el cambio del pedido;
// aquí están las lecturas, las entradas, los ajustes y el historial.
//
// Permisos: el rol solo tiene PutItem, GetItem, UpdateItem y Query (infra/iam.tf): nada de Batch* ni DeleteItem.
import "server-only";
import { randomBytes } from "node:crypto";
import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { awsClientConfig } from "./aws";
import type { Product } from "./products";
import type { Movement, MovementReason } from "./stock-shared";

const KEEP_SECONDS = 2 * 365 * 24 * 60 * 60;
const table = () => process.env.PEDIDOS_TABLE ?? "";
export const stockEnabled = () => Boolean(process.env.PEDIDOS_TABLE);

let client: DynamoDBDocumentClient | undefined;
const db = () =>
  (client ??= DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig("vitalquimia-stock")), {
    marshallOptions: { removeUndefinedValues: true },
  }));

export const stockKey = (sku: string) => `stock#${sku}`;
const SKU = /^[a-z0-9-]+\/[a-z0-9-]+$/;
export const isSku = (s: unknown): s is string => typeof s === "string" && s.length <= 200 && SKU.test(s);

export type StockRecord = { sku: string; unidades: number | null; actualizado?: string; actualizadoPor?: string };

const asNumber = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Todo el stock registrado (con o sin control), por SKU. */
export async function listStock(): Promise<Map<string, StockRecord>> {
  const out = new Map<string, StockRecord>();
  let start: Record<string, unknown> | undefined;
  do {
    const res = await db().send(
      new QueryCommand({
        TableName: table(),
        IndexName: "por_fecha",
        KeyConditionExpression: "tipo = :t",
        ExpressionAttributeValues: { ":t": "stock" },
        ExclusiveStartKey: start,
      }),
    );
    for (const i of res.Items ?? []) {
      const sku = String(i.sku ?? "");
      if (sku) out.set(sku, { sku, unidades: asNumber(i.unidades), actualizado: i.actualizado, actualizadoPor: i.actualizadoPor });
    }
    start = res.LastEvaluatedKey;
  } while (start);
  return out;
}

/** Unidades de los SKU controlados entre `skus` (lectura consistente). Los que no aparecen están sin control. */
export async function getStock(skus: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(skus)];
  const rows = await Promise.all(
    unique.map((sku) => db().send(new GetCommand({ TableName: table(), Key: { id: stockKey(sku) }, ConsistentRead: true }))),
  );
  const out = new Map<string, number>();
  rows.forEach((r, i) => {
    const n = asNumber(r.Item?.unidades);
    if (n !== null) out.set(unique[i], n);
  });
  return out;
}

/** Disponibilidad derivada (ADR 0007): agotado = marca manual o stock controlado en 0. No muestra cantidades al cliente. */
export function applyStock(products: Product[], stock: Map<string, StockRecord | number>): Product[] {
  if (!stock.size) return products;
  return products.map((p) => ({
    ...p,
    variants: p.variants.map((v) => {
      const s = stock.get(`${p.slug}/${v.id}`);
      const n = typeof s === "number" ? s : (s?.unidades ?? null);
      return n !== null && n <= 0 ? { ...v, soldOut: true } : v;
    }),
  }));
}

export type StockWrite = { status: "ok"; antes: number | null; saldo: number | null } | { status: "conflict"; actual: number | null } | { status: "sin_control" };

const baseSet = "tipo = :tipo, sku = :sku, creado = if_not_exists(creado, :now), actualizado = :now, actualizadoPor = :por";

/** Entrada de mercancía: suma unidades a un SKU que ya está controlado. */
export async function addUnits(sku: string, cantidad: number, por: string): Promise<StockWrite> {
  const now = new Date().toISOString();
  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id: stockKey(sku) },
        UpdateExpression: `SET ${baseSet} ADD unidades :d`,
        ConditionExpression: "attribute_exists(unidades)",
        ExpressionAttributeValues: { ":tipo": "stock", ":sku": sku, ":now": now, ":por": por, ":d": cantidad },
        ReturnValues: "ALL_NEW",
      }),
    );
    const saldo = asNumber(res.Attributes?.unidades);
    return { status: "ok", antes: saldo === null ? null : saldo - cantidad, saldo };
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return { status: "sin_control" };
    throw error;
  }
}

/**
 * Fija las unidades (ajuste o conteo) solo si siguen siendo las que vio el operador (`esperado`; null = sin control).
 * Si una venta las cambió mientras tanto, devuelve conflicto con el valor actual.
 */
export async function setUnits(sku: string, unidades: number, esperado: number | null, por: string): Promise<StockWrite> {
  const now = new Date().toISOString();
  try {
    await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id: stockKey(sku) },
        UpdateExpression: `SET ${baseSet}, unidades = :u`,
        ConditionExpression: esperado === null ? "attribute_not_exists(unidades)" : "unidades = :e",
        ExpressionAttributeValues: {
          ":tipo": "stock",
          ":sku": sku,
          ":now": now,
          ":por": por,
          ":u": unidades,
          ...(esperado === null ? {} : { ":e": esperado }),
        },
      }),
    );
    return { status: "ok", antes: esperado, saldo: unidades };
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    return { status: "conflict", actual: (await getStock([sku])).get(sku) ?? null };
  }
}

/** Deja un SKU sin control (se vende sin límite). Conserva el ítem y su historial. */
export async function clearControl(sku: string, esperado: number, por: string): Promise<StockWrite> {
  const now = new Date().toISOString();
  try {
    await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id: stockKey(sku) },
        UpdateExpression: "SET actualizado = :now, actualizadoPor = :por REMOVE unidades",
        ConditionExpression: "unidades = :e",
        ExpressionAttributeValues: { ":now": now, ":por": por, ":e": esperado },
      }),
    );
    return { status: "ok", antes: esperado, saldo: null };
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    return { status: "conflict", actual: (await getStock([sku])).get(sku) ?? null };
  }
}

/** Guarda movimientos. Si falla, solo queda en el log: el stock ya cambió y no se puede deshacer por esto. */
export async function logMovements(movs: Omit<Movement, "creado">[]) {
  if (!movs.length) return;
  const now = Date.now();
  await Promise.all(
    movs.map((m, i) => {
      const creado = new Date(now + i).toISOString(); // +i ms: orden estable dentro de un mismo pedido
      return db()
        .send(
          new PutCommand({
            TableName: table(),
            Item: { ...m, id: `mov#${creado}#${randomBytes(3).toString("hex")}`, tipo: "movimiento", creado, expira: Math.floor(now / 1000) + KEEP_SECONDS },
          }),
        )
        .catch((error) => console.error("[stock] No se pudo guardar el movimiento:", m.sku, error));
    }),
  );
}

/** Movimientos más recientes primero. */
export async function listMovements(limit = 80): Promise<Movement[]> {
  const res = await db().send(
    new QueryCommand({
      TableName: table(),
      IndexName: "por_fecha",
      KeyConditionExpression: "tipo = :t",
      ExpressionAttributeValues: { ":t": "movimiento" },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );
  return (res.Items ?? []).map((i) => ({
    creado: String(i.creado),
    sku: String(i.sku),
    nombre: String(i.nombre ?? i.sku),
    delta: Number(i.delta) || 0,
    saldo: asNumber(i.saldo),
    motivo: String(i.motivo) as MovementReason,
    ref: i.ref ? String(i.ref) : undefined,
    nota: i.nota ? String(i.nota) : undefined,
    por: String(i.por ?? ""),
  }));
}
