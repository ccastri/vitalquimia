// Límite de intentos fallidos de ingreso a /admin, guardado en la tabla de pedidos (ítems "login#…",
// fuera del índice de pedidos). Funciona entre instancias de Vercel, a diferencia de un contador en memoria.
//   - Por usuario: 5 fallos en 15 min bloquean ese usuario 15 min.
//   - Por IP: 20 fallos en 15 min bloquean esa IP 15 min (alguien probando muchos usuarios).
// Si la tabla no está configurada o no responde, no bloquea (se registra el error): mejor eso que dejar
// a los operadores sin poder entrar.
import "server-only";
import { createHash } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { awsClientConfig } from "./aws";

const WINDOW_SECONDS = 15 * 60;
const LIMITS = { u: 5, ip: 20 } as const;

const table = () => process.env.PEDIDOS_TABLE ?? "";
let client: DynamoDBDocumentClient | undefined;
const db = () => (client ??= DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig("vitalquimia-login"))));

// La IP se guarda resumida: no hace falta conservarla en claro.
const ipKey = (ip: string) => `login#ip#${createHash("sha256").update(ip).digest("base64url").slice(0, 22)}`;
const userKey = (user: string) => `login#u#${user.slice(0, 60)}`;
const nowSeconds = () => Math.floor(Date.now() / 1000);

type Counter = { fallas: number; expira: number };

async function read(id: string): Promise<Counter | null> {
  const res = await db().send(new GetCommand({ TableName: table(), Key: { id }, ConsistentRead: true }));
  const item = res.Item as Counter | undefined;
  // El TTL de DynamoDB borra tarde (hasta 48 h): la ventana se respeta aquí.
  return item && item.expira > nowSeconds() ? item : null;
}

/** Minutos que faltan si el usuario o la IP están bloqueados; 0 si puede intentar. */
export async function lockedMinutes(user: string, ip: string): Promise<number> {
  if (!table()) return 0;
  try {
    const [u, i] = await Promise.all([read(userKey(user)), ip ? read(ipKey(ip)) : null]);
    const until = Math.max(
      u && u.fallas >= LIMITS.u ? u.expira : 0,
      i && i.fallas >= LIMITS.ip ? i.expira : 0,
    );
    return until ? Math.ceil((until - nowSeconds()) / 60) : 0;
  } catch (error) {
    console.error("[login] No se pudo revisar el límite de intentos:", error);
    return 0;
  }
}

async function bump(id: string, limit: number) {
  const now = nowSeconds();
  const current = await read(id);
  if (!current) {
    await db().send(new PutCommand({ TableName: table(), Item: { id, fallas: 1, expira: now + WINDOW_SECONDS } }));
    return;
  }
  // Al llegar al límite, el bloqueo dura una ventana completa desde el último fallo.
  const reached = current.fallas + 1 >= limit;
  await db().send(
    new UpdateCommand({
      TableName: table(),
      Key: { id },
      UpdateExpression: reached ? "ADD fallas :uno SET expira = :exp" : "ADD fallas :uno",
      ExpressionAttributeValues: reached ? { ":uno": 1, ":exp": now + WINDOW_SECONDS } : { ":uno": 1 },
    }),
  );
}

/** Registra un intento fallido para el usuario y la IP. */
export async function recordFailure(user: string, ip: string) {
  if (!table()) return;
  try {
    await Promise.all([bump(userKey(user), LIMITS.u), ip ? bump(ipKey(ip), LIMITS.ip) : null]);
  } catch (error) {
    console.error("[login] No se pudo registrar el intento fallido:", error);
  }
}

/** Ingreso correcto: el usuario vuelve a tener todos sus intentos. */
export async function clearFailures(user: string) {
  if (!table()) return;
  try {
    await db().send(new PutCommand({ TableName: table(), Item: { id: userKey(user), fallas: 0, expira: nowSeconds() } }));
  } catch (error) {
    console.error("[login] No se pudo reiniciar el contador:", error);
  }
}
