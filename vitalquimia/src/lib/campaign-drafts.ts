// Borradores de campaña en DynamoDB (spec 003, ADR 0008): ítems `campana#<uuid>` en la tabla única (ADR 0002).
// Concurrencia:
// - Guardar exige la versión que vio el admin (CA-5).
// - Publicar toma un bloqueo condicional con vencimiento: solo una publicación avanza a la vez (CA-9).
// - Cada id de Meta se guarda apenas existe, con la condición de seguir «publicando» (reanudación sin duplicar, CA-8).
import "server-only";
import { randomUUID } from "node:crypto";
import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { awsClientConfig } from "./aws";
import type { DraftData, DraftState, MetaIds } from "./campaign-draft";

const table = () => process.env.PEDIDOS_TABLE ?? "";
export const draftsEnabled = () => Boolean(table());

const DISCARD_KEEP_SECONDS = 90 * 24 * 60 * 60;
const LOCK_MS = 5 * 60 * 1000;

let client: DynamoDBDocumentClient | undefined;
const db = () =>
  (client ??= DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig("vitalquimia-campanas")), {
    marshallOptions: { removeUndefinedValues: true },
  }));

const key = (id: string) => ({ id: `campana#${id}` });
const ID = /^[0-9a-f-]{36}$/;
export const isDraftId = (id: unknown): id is string => typeof id === "string" && ID.test(id);

export type DraftRecord = {
  id: string;
  creado: string;
  actualizado: string;
  autor: string;
  actualizadoPor: string;
  version: number;
  estado: DraftState;
  datos: DraftData;
  meta: MetaIds;
  error?: string;
  bloqueoHasta?: string;
  publicadaEn?: string;
  activadaEn?: string;
};

function toRecord(item: Record<string, unknown>): DraftRecord {
  return {
    id: String(item.id).replace(/^campana#/, ""),
    creado: String(item.creado),
    actualizado: String(item.actualizado ?? item.creado),
    autor: String(item.autor ?? ""),
    actualizadoPor: String(item.actualizadoPor ?? item.autor ?? ""),
    version: Number(item.version ?? 0),
    estado: (item.estado as DraftState) ?? "borrador",
    datos: item.datos as DraftData,
    meta: (item.meta as MetaIds) ?? {},
    error: item.error ? String(item.error) : undefined,
    bloqueoHasta: item.bloqueoHasta ? String(item.bloqueoHasta) : undefined,
    publicadaEn: item.publicadaEn ? String(item.publicadaEn) : undefined,
    activadaEn: item.activadaEn ? String(item.activadaEn) : undefined,
  };
}

export async function createDraft(autor: string, datos: DraftData): Promise<string> {
  const id = randomUUID();
  const now = new Date().toISOString();
  await db().send(
    new PutCommand({
      TableName: table(),
      Item: { ...key(id), tipo: "campana", creado: now, actualizado: now, autor, actualizadoPor: autor, version: 1, estado: "borrador", datos, meta: { imagenes: {} } },
      ConditionExpression: "attribute_not_exists(id)",
    }),
  );
  return id;
}

export async function getDraft(id: string): Promise<DraftRecord | null> {
  const res = await db().send(new GetCommand({ TableName: table(), Key: key(id), ConsistentRead: true }));
  return res.Item && res.Item.tipo === "campana" ? toRecord(res.Item) : null;
}

/** Borradores más recientes primero (sin los descartados). */
export async function listDrafts(limit = 50): Promise<DraftRecord[]> {
  const res = await db().send(
    new QueryCommand({
      TableName: table(),
      IndexName: "por_fecha",
      KeyConditionExpression: "tipo = :t",
      ExpressionAttributeValues: { ":t": "campana" },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );
  return (res.Items ?? []).map(toRecord).filter((d) => d.estado !== "descartada");
}

type Write = { status: "ok"; version: number } | { status: "conflict" };

/** Guarda el borrador si sigue en la versión que vio el admin y todavía se puede editar (CA-5). */
export async function saveDraft(id: string, version: number, datos: DraftData, por: string): Promise<Write> {
  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: key(id),
        UpdateExpression: "SET datos = :d, actualizado = :now, actualizadoPor = :por, #v = #v + :one",
        ConditionExpression: "#v = :v AND (#e = :b OR #e = :i)",
        ExpressionAttributeNames: { "#v": "version", "#e": "estado" },
        ExpressionAttributeValues: { ":d": datos, ":now": new Date().toISOString(), ":por": por, ":one": 1, ":v": version, ":b": "borrador", ":i": "incompleta" },
        ReturnValues: "ALL_NEW",
      }),
    );
    return { status: "ok", version: Number(res.Attributes?.version) };
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return { status: "conflict" };
    throw error;
  }
}

/**
 * Toma el bloqueo de publicación: solo si la versión coincide y el borrador está en borrador o incompleto, o si otro
 * intento quedó colgado y su bloqueo ya venció (CA-9). Devuelve el borrador bloqueado o null.
 */
export async function lockForPublish(id: string, version: number, por: string): Promise<DraftRecord | null> {
  const now = new Date();
  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: key(id),
        UpdateExpression: "SET #e = :p, bloqueoHasta = :hasta, actualizado = :now, actualizadoPor = :por REMOVE #err",
        ConditionExpression: "#v = :v AND (#e = :b OR #e = :i OR (#e = :p AND bloqueoHasta < :now))",
        ExpressionAttributeNames: { "#v": "version", "#e": "estado", "#err": "error" },
        ExpressionAttributeValues: {
          ":p": "publicando",
          ":b": "borrador",
          ":i": "incompleta",
          ":v": version,
          ":now": now.toISOString(),
          ":hasta": new Date(now.getTime() + LOCK_MS).toISOString(),
          ":por": por,
        },
        ReturnValues: "ALL_NEW",
      }),
    );
    return res.Attributes ? toRecord(res.Attributes) : null;
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return null;
    throw error;
  }
}

/** Guarda un id de Meta mientras el borrador sigue «publicando». `field` es un campo de MetaIds o `imagenes.<sku>`. */
export async function saveMetaId(id: string, field: Exclude<keyof MetaIds, "imagenes"> | { imagen: string }, value: string) {
  const names: Record<string, string> = { "#m": "meta", "#e": "estado" };
  let path: string;
  if (typeof field === "string") {
    names["#f"] = field;
    path = "#m.#f";
  } else {
    names["#img"] = "imagenes";
    names["#sku"] = field.imagen;
    path = "#m.#img.#sku";
  }
  await db().send(
    new UpdateCommand({
      TableName: table(),
      Key: key(id),
      UpdateExpression: `SET ${path} = :val`,
      ConditionExpression: "#e = :p",
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: { ":val": value, ":p": "publicando" },
    }),
  );
}

/** Cierra la publicación: «publicada» o «incompleta» con el error de Meta (CA-8). */
export async function finishPublish(id: string, ok: boolean, error?: string) {
  const now = new Date().toISOString();
  await db().send(
    new UpdateCommand({
      TableName: table(),
      Key: key(id),
      UpdateExpression: ok
        ? "SET #e = :s, publicadaEn = :now, actualizado = :now REMOVE bloqueoHasta, #err"
        : "SET #e = :s, #err = :msg, actualizado = :now REMOVE bloqueoHasta",
      ConditionExpression: "#e = :p",
      ExpressionAttributeNames: { "#e": "estado", "#err": "error" },
      ExpressionAttributeValues: { ":s": ok ? "publicada" : "incompleta", ":now": now, ":p": "publicando", ...(ok ? {} : { ":msg": (error ?? "Error desconocido").slice(0, 1000) }) },
    }),
  );
}

export async function markActivated(id: string, por: string) {
  const now = new Date().toISOString();
  await db().send(
    new UpdateCommand({
      TableName: table(),
      Key: key(id),
      UpdateExpression: "SET activadaEn = :now, actualizado = :now, actualizadoPor = :por",
      ConditionExpression: "#e = :pub",
      ExpressionAttributeNames: { "#e": "estado" },
      ExpressionAttributeValues: { ":now": now, ":por": por, ":pub": "publicada" },
    }),
  );
}

/** Descarta el borrador (expira a los 90 días). No se puede mientras se publica. */
export async function discardDraft(id: string, version: number, por: string): Promise<Write> {
  const now = new Date();
  try {
    const res = await db().send(
      new UpdateCommand({
        TableName: table(),
        Key: key(id),
        UpdateExpression: "SET #e = :d, actualizado = :now, actualizadoPor = :por, expira = :exp, #v = #v + :one",
        ConditionExpression: "#v = :v AND #e <> :p",
        ExpressionAttributeNames: { "#e": "estado", "#v": "version" },
        ExpressionAttributeValues: {
          ":d": "descartada",
          ":now": now.toISOString(),
          ":por": por,
          ":exp": Math.floor(now.getTime() / 1000) + DISCARD_KEEP_SECONDS,
          ":one": 1,
          ":v": version,
          ":p": "publicando",
        },
        ReturnValues: "ALL_NEW",
      }),
    );
    return { status: "ok", version: Number(res.Attributes?.version) };
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return { status: "conflict" };
    throw error;
  }
}
