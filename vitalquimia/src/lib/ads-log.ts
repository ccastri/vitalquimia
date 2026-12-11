// Registro de cambios de pauta hechos desde /admin/campanas: quién pausó, activó o cambió un presupuesto.
// Igual que el historial del catálogo: ítems con tipo "pauta" en la tabla de pedidos, borrados a los 2 años.
import "server-only";
import { randomBytes } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { awsClientConfig } from "./aws";

const KEEP_SECONDS = 2 * 365 * 24 * 60 * 60;
const table = () => process.env.PEDIDOS_TABLE ?? "";

let client: DynamoDBDocumentClient | undefined;
const db = () =>
  (client ??= DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig("vitalquimia-pauta")), {
    marshallOptions: { removeUndefinedValues: true },
  }));

export type AdsChange = { creado: string; por: string; campana: string; detalle: string };

export async function logAdsChange(por: string, campana: string, detalle: string) {
  if (!table()) return;
  const now = new Date();
  try {
    await db().send(
      new PutCommand({
        TableName: table(),
        Item: {
          id: `pauta#${now.toISOString()}#${randomBytes(3).toString("hex")}`,
          tipo: "pauta",
          creado: now.toISOString(),
          por,
          campana,
          detalle,
          expira: Math.floor(now.getTime() / 1000) + KEEP_SECONDS,
        },
      }),
    );
  } catch (error) {
    console.error("[pauta] No se pudo guardar el registro:", error);
  }
}

export async function listAdsChanges(limit = 20): Promise<AdsChange[]> {
  if (!table()) return [];
  const res = await db().send(
    new QueryCommand({
      TableName: table(),
      IndexName: "por_fecha",
      KeyConditionExpression: "tipo = :t",
      ExpressionAttributeValues: { ":t": "pauta" },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );
  return (res.Items ?? []).map((i) => ({ creado: String(i.creado), por: String(i.por), campana: String(i.campana), detalle: String(i.detalle) }));
}
