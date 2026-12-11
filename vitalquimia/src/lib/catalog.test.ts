import { describe, expect, it } from "vitest";
import { emptyRow, rowSku, rowsToTable, type CatalogRow } from "./catalog-rows";
import { rowsToProducts } from "./catalog";

describe("rowsToProducts", () => {
  it("spec 002 CA-9: el SKU del inventario coincide con el id de la variante en la tienda", () => {
    const rows: CatalogRow[] = [
      { ...emptyRow(), id: "Khamrah", nombre: "Khamrah", presentacion: "Caja", ml: "100", precio: "150000" },
      { ...emptyRow(), id: "Khamrah", nombre: "Khamrah", presentacion: "Cofre", ml: "100", precio: "190000" },
      { ...emptyRow(), id: "Kit Ámbar", nombre: "Kit Ámbar", tipo: "Kit", presentacion: "", ml: "", precio: "90000" },
    ];
    const products = rowsToProducts(rowsToTable(rows));
    const ids = products.flatMap((p) => p.variants.map((v) => `${p.slug}/${v.id}`)).sort();
    expect(ids).toEqual(rows.map(rowSku).sort());
  });
});
