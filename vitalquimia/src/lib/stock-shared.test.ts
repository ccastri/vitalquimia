import { describe, expect, it } from "vitest";
import { rowSku, variantIdentity, emptyRow, rowsToTable } from "./catalog-rows";
import { crossedZero, diffUnits, lowStockThreshold, orderUnits, parseCount, stockLevel, stockTransition } from "./stock-shared";

// Spec 002 · Stock por unidades. Cada prueba nombra el criterio que cubre.

describe("stockTransition", () => {
  it("CA-2: confirmar un pedido por confirmar descuenta", () => {
    expect(stockTransition("nuevo", "confirmado", false)).toBe("descontar");
    expect(stockTransition("sin_respuesta", "confirmado", false)).toBe("descontar");
  });
  it("CA-5: cancelar o dejar sin respuesta un pedido confirmado devuelve", () => {
    expect(stockTransition("confirmado", "cancelado", true)).toBe("devolver");
    expect(stockTransition("confirmado", "sin_respuesta", true)).toBe("devolver");
    expect(stockTransition("enviado", "cancelado", true)).toBe("devolver");
  });
  it("CA-5: no descuenta dos veces ni devuelve lo que no descontó", () => {
    expect(stockTransition("nuevo", "confirmado", true)).toBeNull();
    expect(stockTransition("cancelado", "nuevo", false)).toBeNull();
  });
  it("CA-5: avanzar entre estados de venta no mueve el stock", () => {
    expect(stockTransition("confirmado", "enviado", true)).toBeNull();
    expect(stockTransition("enviado", "entregado", true)).toBeNull();
  });
  it("CA-7: un pedido confirmado antes del stock no devuelve al cancelarse", () => {
    expect(stockTransition("confirmado", "cancelado", false)).toBeNull();
  });
});

describe("orderUnits", () => {
  it("CA-2: suma líneas repetidas del mismo SKU", () => {
    const units = orderUnits([
      { slug: "khamrah", varianteId: "100-ml", cantidad: 1 },
      { slug: "khamrah", varianteId: "100-ml", cantidad: 2 },
      { slug: "yara", varianteId: "100-ml", cantidad: 1 },
    ]);
    expect(units.get("khamrah/100-ml")).toBe(3);
    expect(units.get("yara/100-ml")).toBe(1);
  });
});

describe("diffUnits", () => {
  const tracked = new Set(["a/1", "b/1", "c/1"]);
  it("CA-6: subir la cantidad descuenta la diferencia", () => {
    const r = diffUnits([{ sku: "a/1", cantidad: 1 }], new Map([["a/1", 3]]), tracked);
    expect(r.changes).toEqual([{ sku: "a/1", delta: -2 }]);
    expect(r.after).toEqual([{ sku: "a/1", cantidad: 3 }]);
  });
  it("CA-6: quitar un producto lo devuelve y agregar otro lo descuenta", () => {
    const r = diffUnits([{ sku: "a/1", cantidad: 2 }], new Map([["b/1", 1]]), tracked);
    expect(r.changes).toEqual(expect.arrayContaining([{ sku: "a/1", delta: 2 }, { sku: "b/1", delta: -1 }]));
    expect(r.after).toEqual([{ sku: "b/1", cantidad: 1 }]);
  });
  it("CA-1: un SKU sin control no se descuenta ni se guarda", () => {
    const r = diffUnits([], new Map([["x/1", 5]]), tracked);
    expect(r.changes).toEqual([]);
    expect(r.after).toEqual([]);
  });
  it("sin cambios, no hay movimientos", () => {
    const r = diffUnits([{ sku: "a/1", cantidad: 2 }], new Map([["a/1", 2]]), tracked);
    expect(r.changes).toEqual([]);
  });
});

describe("stockLevel", () => {
  it("CA-14: estados por unidades y umbral", () => {
    expect(stockLevel(undefined, 3)).toBe("sin_control");
    expect(stockLevel(0, 3)).toBe("agotado");
    expect(stockLevel(-1, 3)).toBe("agotado");
    expect(stockLevel(3, 3)).toBe("bajo");
    expect(stockLevel(4, 3)).toBe("disponible");
  });
  it("CA-13: STOCK_BAJO configurable, 3 por defecto", () => {
    expect(lowStockThreshold(undefined)).toBe(3);
    expect(lowStockThreshold("5")).toBe(5);
    expect(lowStockThreshold("x")).toBe(3);
  });
  it("CA-9: cruzar el cero", () => {
    expect(crossedZero(1, 0)).toBe(true);
    expect(crossedZero(0, 4)).toBe(true);
    expect(crossedZero(5, 2)).toBe(false);
  });
});

describe("parseCount", () => {
  it("CA-11: vacío no cambia nada", () => {
    expect(parseCount("")).toEqual({ value: null });
    expect(parseCount(null)).toEqual({ value: null });
  });
  it("CA-11: acepta enteros, decimales de Excel y miles", () => {
    expect(parseCount(12)).toEqual({ value: 12 });
    expect(parseCount("12.0")).toEqual({ value: 12 });
    expect(parseCount("1.200")).toEqual({ value: 1200 });
    expect(parseCount("0")).toEqual({ value: 0 });
  });
  it("CA-11: rechaza negativos, decimales y texto", () => {
    expect(parseCount(-1)).toHaveProperty("error");
    expect(parseCount(1.5)).toHaveProperty("error");
    expect(parseCount("doce")).toHaveProperty("error");
    expect(parseCount("-3")).toHaveProperty("error");
  });
});

describe("identidad del SKU", () => {
  it("CA-9: rowSku sigue la misma regla que la tienda", () => {
    const row = { ...emptyRow(), id: "9AM Dive", nombre: "9AM Dive", presentacion: "Caja", ml: "100" };
    expect(rowSku(row)).toBe("9am-dive/100-ml-caja");
    const kit = { ...emptyRow(), id: "Kit Yara", nombre: "Kit Yara", tipo: "Kit", presentacion: "", ml: "" };
    expect(rowSku(kit)).toBe("kit-yara/unico");
    expect(variantIdentity(kit).label).toBe("Único");
    expect(rowsToTable([row])[1][0]).toBe("9AM Dive");
  });
});
