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
import type { Order, OrderState } from "./orders-shared";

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
  data: Omit<Order, "id" | "tipo" | "creado" | "estado">,
  intento: string,
): Promise<{ id: string; repetido: boolean }> {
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
      historial: [{ estado: "nuevo", por: "cliente", en: creado }],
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
      return { id: order.id, repetido: false };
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

/** Pedidos más recientes primero. */
export async function listOrders(limit = 300): Promise<Order[]> {
  const orders: Order[] = [];
  let start: Record<string, unknown> | undefined;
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
  return orders;
}

export type StateChange =
  | { status: "ok"; order: Order }
  | { status: "conflict"; order: Order } // otro operador lo cambió antes: `order` es el estado actual
  | { status: "missing" };

/**
 * Cambia el estado solo si sigue siendo `previo` (el que vio el operador) y agrega el cambio
 * al historial en la misma escritura (no puede quedar un estado sin su registro).
 */
export async function setOrderState(
  id: string,
  previo: OrderState,
  estado: OrderState,
  operator: string,
): Promise<StateChange> {
  const now = new Date().toISOString();
  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: { id },
        UpdateExpression:
          "SET estado = :e, actualizado = :a, actualizadoPor = :o, historial = list_append(if_not_exists(historial, :vacio), :h)",
        ConditionExpression: "tipo = :t AND estado = :p",
        ExpressionAttributeValues: {
          ":e": estado,
          ":p": previo,
          ":t": "pedido",
          ":a": now,
          ":o": operator,
          ":vacio": [],
          ":h": [{ estado, por: operator, en: now }],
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
