// Historial de cambios del catálogo: quién cambió qué y cuándo (precio, foto, visible, agotado…).
// Se guarda en la tabla de pedidos con tipo "catalogo", así se consulta por fecha con el mismo índice
// `por_fecha` y no hace falta otra tabla ni otros permisos. Se borra solo a los 2 años (TTL `expira`).
import "server-only";
import { randomBytes } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { awsClientConfig } from "./aws";
import { COLUMNS, type CatalogRow } from "./catalog-rows";
import { formatPrice } from "./site";

const KEEP_SECONDS = 2 * 365 * 24 * 60 * 60;

export type CatalogChange = { creado: string; por: string; titulo: string; detalle: string[] };

const table = () => process.env.PEDIDOS_TABLE ?? "";
let client: DynamoDBDocumentClient | undefined;
const db = () =>
  (client ??= DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig("vitalquimia-catalogo")), {
    marshallOptions: { removeUndefinedValues: true },
  }));

const LABEL: Record<(typeof COLUMNS)[number], string> = {
  id: "Id",
  nombre: "Nombre",
  casa: "Casa",
  para: "Para",
  tipo: "Tipo",
  presentacion: "Presentación",
  ml: "ml",
  costo: "Costo",
  precio: "Precio",
  foto: "Foto",
  nuevo: "Nuevo",
  activo: "Visible",
  agotado: "Agotado",
};

const show = (c: (typeof COLUMNS)[number], v: string | undefined) => {
  if (!v) return c === "nuevo" || c === "activo" || c === "agotado" ? "no" : "—";
  if (c === "precio" || c === "costo") return formatPrice(Number(v));
  if (c === "foto") return "nueva foto";
  if (c === "nuevo" || c === "activo" || c === "agotado") return v === "SI" ? "sí" : "no";
  return v;
};

/** "Precio: $150.000 → $160.000" por cada columna que cambió. */
export function describeRowChange(before: CatalogRow | null, after: CatalogRow): string[] {
  if (!before) return ["Presentación nueva"];
  return COLUMNS.filter((c) => (before[c] ?? "") !== (after[c] ?? "") && !(c === "agotado" && !before[c] && after[c] === "NO")).map(
    (c) => (c === "foto" ? "Foto cambiada" : `${LABEL[c]}: ${show(c, before[c])} → ${show(c, after[c])}`),
  );
}

export const rowLabel = (r: CatalogRow) =>
  `${r.nombre}${[r.ml && `${r.ml} ml`, r.presentacion].filter(Boolean).length ? ` (${[r.ml && `${r.ml} ml`, r.presentacion].filter(Boolean).join(" · ")})` : ""}`;

/** Guarda un cambio. Si falla, solo se registra en el log: el catálogo ya quedó guardado. */
export async function logCatalogChange(por: string, titulo: string, detalle: string[]) {
  if (!table() || !detalle.length) return;
  const now = new Date();
  try {
    await db().send(
      new PutCommand({
        TableName: table(),
        Item: {
          id: `catalogo#${now.toISOString()}#${randomBytes(3).toString("hex")}`,
          tipo: "catalogo",
          creado: now.toISOString(),
          por,
          titulo,
          detalle: detalle.slice(0, 400),
          expira: Math.floor(now.getTime() / 1000) + KEEP_SECONDS,
        },
      }),
    );
  } catch (error) {
    console.error("[catalogo] No se pudo guardar el historial:", error);
  }
}

/** Cambios más recientes primero. */
export async function listCatalogChanges(limit = 40): Promise<CatalogChange[]> {
  if (!table()) return [];
  const res = await db().send(
    new QueryCommand({
      TableName: table(),
      IndexName: "por_fecha",
      KeyConditionExpression: "tipo = :t",
      ExpressionAttributeValues: { ":t": "catalogo" },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );
  return (res.Items ?? []).map((i) => ({
    creado: String(i.creado),
    por: String(i.por),
    titulo: String(i.titulo),
    detalle: Array.isArray(i.detalle) ? i.detalle.map(String) : [],
  }));
}
