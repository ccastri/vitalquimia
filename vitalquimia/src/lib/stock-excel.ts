// Conteo físico con Excel (spec 002, CA-11): plantilla con todas las presentaciones y lectura del conteo.
import "server-only";
import ExcelJS from "exceljs";
import { cellText } from "./catalog-excel";
import type { InventoryRow } from "./inventory";
import { parseCount } from "./stock-shared";

const SHEET = "Conteo";
export const MAX_COUNT_BYTES = 900 * 1024;

export async function countTemplate(rows: InventoryRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "sku (no editar)", key: "sku", width: 34 },
    { header: "Producto", key: "nombre", width: 32 },
    { header: "Presentación", key: "presentacion", width: 18 },
    { header: "Visible", key: "visible", width: 9 },
    { header: "Unidades en el sistema", key: "unidades", width: 14 },
    { header: "Conteo", key: "conteo", width: 10 },
  ];
  for (const r of rows) {
    ws.addRow({ sku: r.sku, nombre: r.nombre, presentacion: r.presentacion, visible: r.visible ? "Sí" : "No", unidades: r.unidades ?? "sin control", conteo: null });
  }
  ws.getRow(1).font = { bold: true };
  ws.getColumn("conteo").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF4D6" } };
  ws.getCell("F1").note = "Escribe las unidades contadas. Deja vacío lo que no contaste: no cambia.";

  const help = wb.addWorksheet("Instrucciones");
  [
    "Conteo de inventario — Vitalquimia",
    "",
    "1. Cuenta la mercancía y escribe las unidades en la columna «Conteo».",
    "2. Deja vacía la fila de lo que no contaste: se queda como está.",
    "3. Escribe 0 si no hay unidades: la presentación queda agotada en la tienda y en Meta.",
    "4. Un número en una presentación «sin control» empieza a controlarla desde ese número.",
    "5. No cambies la columna sku ni el orden de las columnas.",
    "6. En /admin/inventario → Cargar conteo verás los cambios antes de aplicarlos.",
  ].forEach((t, i) => {
    help.getCell(`A${i + 1}`).value = t;
    if (i === 0) help.getCell(`A${i + 1}`).font = { bold: true };
  });
  help.getColumn(1).width = 90;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export type CountLine = { fila: number; sku: string; unidades: number };

/** Lee el conteo: solo filas con número en «Conteo». Errores con el número de fila. */
export async function readCount(data: ArrayBuffer): Promise<{ lines: CountLine[]; errors: string[] } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data);
  } catch {
    return { error: "No se pudo leer el archivo. Guárdalo como Excel (.xlsx) e inténtalo de nuevo." };
  }
  const ws = wb.getWorksheet(SHEET) ?? wb.worksheets[0];
  if (!ws) return { error: "El archivo no tiene hojas." };
  let skuCol = 0;
  let countCol = 0;
  ws.getRow(1).eachCell((cell, col) => {
    const name = cellText(cell.value).trim().toLowerCase();
    if (name.startsWith("sku")) skuCol = col;
    if (name === "conteo") countCol = col;
  });
  if (!skuCol || !countCol) return { error: "Falta la columna «sku» o «Conteo». Descarga la plantilla de nuevo." };

  const lines: CountLine[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  ws.eachRow((row, fila) => {
    if (fila === 1) return;
    const sku = cellText(row.getCell(skuCol).value).trim();
    const raw = row.getCell(countCol).value;
    const parsed = parseCount(typeof raw === "number" ? raw : cellText(raw));
    if ("error" in parsed) return void errors.push(`Fila ${fila}: ${parsed.error}.`);
    if (parsed.value === null) return;
    if (!sku) return void errors.push(`Fila ${fila}: tiene conteo pero no tiene sku.`);
    if (seen.has(sku)) return void errors.push(`Fila ${fila}: el sku ${sku} está repetido.`);
    seen.add(sku);
    lines.push({ fila, sku, unidades: parsed.value });
  });
  return { lines, errors };
}
