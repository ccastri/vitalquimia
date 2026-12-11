// Prueba de integración del stock contra DynamoDB real (spec 002, CA-1…CA-7, CA-10, CA-12).
// Solo corre con DYNAMO_IT=1 y las variables de .env.local:
//   node --env-file=.env.local node_modules/vitest/vitest.mjs run src/lib/stock.dynamo.test.ts
// Aislamiento: SKU de prueba que no existen en el catálogo y pedidos con fecha del año 2000 (fuera de los
// listados recientes y del resumen). No pasa por las acciones del panel: no avisa por Telegram ni envía nada a Meta.
// Al terminar deja en DYNAMO_IT_IDS (archivo) las llaves creadas, para borrarlas.
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { afterAll, describe, expect, it } from "vitest";
import { awsClientConfig } from "./aws";
import { getOrder, setOrderState, updateOrderData } from "./orders";
import type { Order, OrderLine } from "./orders-shared";
import { addUnits, clearControl, getStock, listMovements, listStock, logMovements, setUnits, stockKey } from "./stock";

const run = process.env.DYNAMO_IT === "1";
const tag = randomBytes(2).toString("hex");
const A = `zz-prueba-agente-${tag}/unico`;
const B = `zz-prueba-agente-${tag}/cofre`;
const C = `zz-prueba-agente-${tag}/sin-control`; // nunca se controla
const created: string[] = [];
const db = DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig("vitalquimia-prueba")), { marshallOptions: { removeUndefinedValues: true } });

const line = (sku: string, cantidad: number): OrderLine => {
  const [slug, varianteId] = sku.split("/");
  return { slug, varianteId, nombre: `Prueba ${varianteId}`, variante: varianteId, cantidad, precio: 1000, total: 1000 * cantidad };
};

let n = 0;
async function putOrder(items: OrderLine[], estado: Order["estado"] = "nuevo"): Promise<string> {
  n++;
  const id = `VQ-000101-Z${tag.toUpperCase().slice(0, 2)}${n}`;
  const order: Order = {
    id,
    tipo: "pedido",
    creado: `2000-01-01T00:00:0${n % 10}.000Z`,
    estado,
    cliente: { nombre: "Cliente Prueba", celular: "3000000000", departamento: "Prueba", ciudad: "Prueba", direccion: "", barrio: "", notas: "" },
    items,
    subtotal: items.reduce((s, i) => s + i.total, 0),
    envioGratis: false,
    pago: "contraentrega",
    origen: "manual",
    historial: [{ estado, por: "prueba-agente", en: new Date().toISOString() }],
  };
  await db.send(new PutCommand({ TableName: process.env.PEDIDOS_TABLE, Item: order, ConditionExpression: "attribute_not_exists(id)" }));
  created.push(id);
  return id;
}

const units = async () => {
  const s = await getStock([A, B, C]);
  return { A: s.get(A) ?? null, B: s.get(B) ?? null, C: s.get(C) ?? null };
};

describe.skipIf(!run)("stock contra DynamoDB real", { timeout: 30_000 }, () => {
  afterAll(async () => {
    created.push(stockKey(A), stockKey(B), stockKey(C));
    const movs = await db.send(
      new QueryCommand({
        TableName: process.env.PEDIDOS_TABLE,
        IndexName: "por_fecha",
        KeyConditionExpression: "tipo = :t",
        FilterExpression: "begins_with(sku, :p)",
        ExpressionAttributeValues: { ":t": "movimiento", ":p": `zz-prueba-agente-${tag}` },
      }),
    );
    for (const m of movs.Items ?? []) created.push(String(m.id));
    writeFileSync(process.env.DYNAMO_IT_IDS ?? "/tmp/dynamo-it-ids.json", JSON.stringify(created));
  });

  it("CA-10: empezar control con un ajuste", async () => {
    expect((await setUnits(A, 2, null, "prueba-agente")).status).toBe("ok");
    expect((await setUnits(B, 5, null, "prueba-agente")).status).toBe("ok");
    expect(await units()).toEqual({ A: 2, B: 5, C: null });
  });

  let o1 = "";
  it("CA-2 y CA-1: confirmar descuenta los SKU controlados en la misma escritura; el sin control no se toca", async () => {
    o1 = await putOrder([line(A, 2), line(B, 1), line(C, 1)]);
    const r = await setOrderState(o1, "nuevo", "confirmado", "prueba-agente");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.order.estado).toBe("confirmado");
    expect(r.order.stock).toEqual(expect.arrayContaining([{ sku: A, cantidad: 2 }, { sku: B, cantidad: 1 }]));
    expect(r.order.stock).toHaveLength(2);
    expect(r.stock).toEqual(expect.arrayContaining([expect.objectContaining({ sku: A, delta: -2, saldo: 0 }), expect.objectContaining({ sku: B, delta: -1, saldo: 4 })]));
    expect(await units()).toEqual({ A: 0, B: 4, C: null });
  });

  it("CA-5: repetir la confirmación es conflicto y no descuenta dos veces", async () => {
    const r = await setOrderState(o1, "nuevo", "confirmado", "prueba-agente");
    expect(r.status).toBe("conflict");
    expect(await units()).toEqual({ A: 0, B: 4, C: null });
  });

  it("CA-3: sin unidades no se confirma y el estado no cambia", async () => {
    const o2 = await putOrder([line(A, 1)]);
    const r = await setOrderState(o2, "nuevo", "confirmado", "prueba-agente");
    expect(r).toEqual({ status: "sin_stock", faltantes: [expect.objectContaining({ sku: A, pedidas: 1, quedan: 0 })] });
    expect((await getOrder(o2))?.estado).toBe("nuevo");
  });

  it("CA-4: dos confirmaciones a la vez por la última unidad: solo una pasa y nunca hay negativos", async () => {
    expect((await setUnits(A, 1, 0, "prueba-agente")).status).toBe("ok");
    const [o3, o4] = [await putOrder([line(A, 1)]), await putOrder([line(A, 1)])];
    const results = await Promise.all([o3, o4].map((id) => setOrderState(id, "nuevo", "confirmado", "prueba-agente")));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === "ok")).toHaveLength(1);
    expect(statuses.some((s) => s === "sin_stock" || s === "conflict")).toBe(true);
    expect((await units()).A).toBe(0);
  });

  it("CA-6: editar un pedido confirmado ajusta solo la diferencia", async () => {
    const before = (await getOrder(o1))!;
    const items = [line(B, 3), line(C, 1)]; // quita A (2) y sube B de 1 a 3
    const r = await updateOrderData(
      o1,
      before.version ?? 0,
      { cliente: before.cliente, items, subtotal: items.reduce((s, i) => s + i.total, 0), envioGratis: false, pago: before.pago },
      "prueba-agente",
      "prueba de edición",
    );
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.order.stock).toEqual([{ sku: B, cantidad: 3 }]);
    expect(await units()).toEqual({ A: 2, B: 2, C: null });
  });

  it("CA-6: si la edición pide más de lo que hay, no se guarda", async () => {
    const before = (await getOrder(o1))!;
    const items = [line(B, 50)];
    const r = await updateOrderData(o1, before.version ?? 0, { cliente: before.cliente, items, subtotal: 50000, envioGratis: false, pago: before.pago }, "prueba-agente", "x");
    expect(r.status).toBe("sin_stock");
    expect((await getOrder(o1))?.stock).toEqual([{ sku: B, cantidad: 3 }]);
    expect(await units()).toEqual({ A: 2, B: 2, C: null });
  });

  it("CA-5: cancelar devuelve exactamente lo descontado, una sola vez", async () => {
    const r = await setOrderState(o1, "confirmado", "cancelado", "prueba-agente");
    expect(r.status).toBe("ok");
    expect(await units()).toEqual({ A: 2, B: 5, C: null });
    expect((await getOrder(o1))?.stock).toBeUndefined();
    const again = await setOrderState(o1, "confirmado", "cancelado", "prueba-agente");
    expect(again.status).toBe("conflict");
    expect(await units()).toEqual({ A: 2, B: 5, C: null });
  });

  it("CA-7: un pedido confirmado antes del stock no devuelve unidades", async () => {
    const o5 = await putOrder([line(B, 2)], "confirmado");
    const r = await setOrderState(o5, "confirmado", "cancelado", "prueba-agente");
    expect(r.status).toBe("ok");
    expect((await units()).B).toBe(5);
  });

  it("CA-10: entradas solo en SKU controlados; ajuste con valor viejo es conflicto; dejar sin control", async () => {
    expect(await addUnits(A, 3, "prueba-agente")).toEqual({ status: "ok", antes: 2, saldo: 5 });
    expect((await addUnits(C, 3, "prueba-agente")).status).toBe("sin_control");
    expect(await setUnits(A, 9, 2, "prueba-agente")).toEqual({ status: "conflict", actual: 5 });
    expect((await clearControl(A, 5, "prueba-agente")).status).toBe("ok");
    expect((await units()).A).toBeNull();
  });

  it("CA-12: movimientos y listado de stock por el índice", async () => {
    await logMovements([{ sku: B, nombre: "Prueba cofre", delta: -1, saldo: 4, motivo: "venta", ref: o1, por: "prueba-agente" }]);
    await new Promise((r) => setTimeout(r, 1500)); // el índice es de lectura eventual
    expect((await listMovements(200)).some((m) => m.sku === B && m.ref === o1)).toBe(true);
    const all = await listStock();
    expect(all.get(B)?.unidades).toBe(5);
    expect(all.get(A)?.unidades).toBeNull();
  });
});
