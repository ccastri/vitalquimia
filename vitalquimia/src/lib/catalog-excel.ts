// Catálogo en Excel: descargar la lista actual y cargarla actualizada (cambios en masa).
// La primera hoja tiene una fila por presentación, con las mismas columnas del catálogo.
//
// Reglas de la carga:
// - Cada fila se identifica por id + presentación + ml (igual que en el panel).
//   Si existe, se actualiza; si no, se crea. No se borra nada: para ocultar, pon «activo» en NO.
// - Las filas del catálogo que no vienen en el archivo quedan como están.
// - Si alguna fila tiene un error, no se aplica nada: primero se ve la vista previa con los errores.
import "server-only";
import ExcelJS from "exceljs";
import { describeRowChange, rowLabel } from "./catalog-log";
import { COLUMNS, GENDERS, PRESENTATIONS, TYPES, rowKey, type CatalogRow } from "./catalog-rows";
import { validateRow } from "./catalog-validate";

const SHEET = "Catálogo";
const INFO = ["actualizado_por", "actualizado"] as const;
// Las acciones del servidor aceptan hasta 1 MB; un catálogo de miles de filas pesa ~100 KB.
export const MAX_IMPORT_BYTES = 900 * 1024;

const WIDTH: Partial<Record<(typeof COLUMNS)[number], number>> = {
  id: 28,
  nombre: 34,
  casa: 18,
  foto: 40,
  precio: 12,
  costo: 12,
};

/** Libro de Excel con el catálogo, listas desplegables y una hoja de instrucciones. */
export async function catalogToExcel(rows: CatalogRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Vitalquimia";
  const ws = wb.addWorksheet(SHEET, { views: [{ state: "frozen", ySplit: 1, xSplit: 2 }] });
  ws.columns = [
    ...COLUMNS.map((c) => ({ header: c, key: c, width: WIDTH[c] ?? 13 })),
    ...INFO.map((c) => ({ header: `${c} (no editar)`, key: c, width: 22 })),
  ];
  for (const r of rows) {
    ws.addRow({
      ...Object.fromEntries(COLUMNS.map((c) => [c, r[c] ?? ""])),
      agotado: r.agotado || "NO",
      ml: r.ml ? Number(r.ml) : "",
      precio: r.precio ? Number(r.precio) : "",
      costo: r.costo ? Number(r.costo) : "",
      actualizado_por: r.actualizado_por ?? "",
      actualizado: r.actualizado ?? "",
    });
  }

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFDFBF0" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3A322D" } };
  for (const c of INFO) ws.getColumn(c).font = { color: { argb: "FF8A7F78" }, italic: true };
  for (const c of ["precio", "costo"] as const) ws.getColumn(c).numFmt = "#,##0";

  // Listas desplegables (también para las filas nuevas que se agreguen abajo).
  const lists: [string, readonly string[]][] = [
    ["para", GENDERS],
    ["tipo", TYPES],
    ["presentacion", PRESENTATIONS.filter(Boolean)],
    ["nuevo", ["SI", "NO"]],
    ["activo", ["SI", "NO"]],
    ["agotado", ["SI", "NO"]],
  ];
  const last = rows.length + 300;
  for (const [col, options] of lists) {
    const letter = ws.getColumn(col).letter;
    for (let i = 2; i <= last; i++) {
      ws.getCell(`${letter}${i}`).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [`"${options.join(",")}"`],
        showErrorMessage: true,
        errorTitle: "Valor no válido",
        error: `Usa: ${options.join(", ")}`,
      };
    }
  }

  const help = wb.addWorksheet("Instrucciones");
  help.getColumn(1).width = 110;
  [
    "CÓMO ACTUALIZAR EL CATÁLOGO EN MASA",
    "",
    "1. Cambia lo que necesites en la hoja «Catálogo»: precios, visible (activo), agotado, nuevo, nombres…",
    "2. Para agregar una presentación, escribe una fila nueva al final. El id puede quedar vacío: se genera del nombre.",
    "3. Guarda el archivo como Excel (.xlsx) y súbelo en /admin → «Cargar Excel». Verás una vista previa antes de aplicar.",
    "",
    "Reglas",
    "• Cada fila se identifica por id + presentación + ml. Si cambias alguno de esos tres, se crea una fila nueva.",
    "• No se borra nada. Para ocultar un producto pon activo = NO. Para dejarlo visible pero sin vender, agotado = SI.",
    "• Las filas que borres del archivo quedan en el catálogo sin cambios.",
    "• Las fotos se suben desde el panel; en el Excel deja la columna foto como está.",
    "• precio y costo en pesos, sin decimales. ml solo el número.",
    "• Las columnas «(no editar)» son informativas y se ignoran al cargar.",
    "• Si otra persona cambia el catálogo mientras revisas la vista previa, se te pedirá revisar de nuevo.",
  ].forEach((t, i) => {
    const cell = help.getCell(`A${i + 1}`);
    cell.value = t;
    if (i === 0 || t === "Reglas") cell.font = { bold: true };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Texto de una celda, sea número, texto, enlace, fórmula o texto con formato. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(Math.round(value));
  if (typeof value === "string" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((t) => t.text).join("");
    if ("hyperlink" in value) return String(value.hyperlink ?? value.text ?? "");
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
    if ("text" in value) return String(value.text);
  }
  return String(value);
}

export type ParsedRow = { fila: number; row: CatalogRow };

/** Lee la primera hoja del archivo. Devuelve las filas o un error de formato. */
export async function excelToRows(data: ArrayBuffer): Promise<{ rows: ParsedRow[] } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data);
  } catch {
    return { error: "No se pudo leer el archivo. Guárdalo como Excel (.xlsx) e inténtalo de nuevo." };
  }
  const ws = wb.getWorksheet(SHEET) ?? wb.worksheets[0];
  if (!ws) return { error: "El archivo no tiene hojas." };

  const index = new Map<string, number>();
  ws.getRow(1).eachCell((cell, col) => {
    const name = cellText(cell.value).trim().toLowerCase().replace(/\s*\(no editar\)$/, "");
    if ((COLUMNS as readonly string[]).includes(name)) index.set(name, col);
  });
  const missing = COLUMNS.filter((c) => c !== "agotado" && !index.has(c));
  if (missing.length) {
    return { error: `Faltan columnas en la primera fila: ${missing.join(", ")}. Usa el archivo de «Descargar Excel» como base.` };
  }

  const rows: ParsedRow[] = [];
  ws.eachRow({ includeEmpty: false }, (r, fila) => {
    if (fila === 1) return;
    const row = Object.fromEntries(
      COLUMNS.map((c) => [c, index.has(c) ? cellText(r.getCell(index.get(c)!).value).trim() : ""]),
    ) as CatalogRow;
    if (COLUMNS.every((c) => !row[c] || (c === "agotado" && row[c] === "NO"))) return; // fila vacía
    rows.push({ fila, row });
  });
  if (rows.length > 3000) return { error: "El archivo tiene más de 3000 filas." };
  return { rows };
}

export type ImportPlan = {
  nuevas: { fila: number; label: string }[];
  cambios: { fila: number; label: string; detalle: string[] }[];
  errores: { fila: number; label: string; error: string }[];
  sinCambios: number;
  /** Filas del catálogo que no vienen en el archivo (se conservan). */
  noIncluidas: number;
  /** Catálogo completo resultante, listo para guardar si no hay errores. */
  result: CatalogRow[];
};

/** Compara el archivo con el catálogo actual: qué se crea, qué cambia y qué tiene errores. */
export function planImport(current: CatalogRow[], parsed: ParsedRow[], operator: string): ImportPlan {
  const now = new Date().toISOString();
  const existing = new Map(current.map((r, i) => [rowKey(r), i]));
  const photos = new Set(current.map((r) => r.foto).filter(Boolean));
  const result = [...current];
  const seen = new Map<string, number>();
  const plan: ImportPlan = { nuevas: [], cambios: [], errores: [], sinCambios: 0, noIncluidas: 0, result };

  for (const { fila, row } of parsed) {
    const label = row.nombre || `(fila ${fila})`;
    const checked = validateRow(row, photos);
    if (typeof checked === "string") {
      plan.errores.push({ fila, label, error: checked });
      continue;
    }
    const key = rowKey(checked);
    if (seen.has(key)) {
      plan.errores.push({ fila, label, error: `Repite la presentación de la fila ${seen.get(key)} (mismo id, presentación y ml).` });
      continue;
    }
    seen.set(key, fila);

    const at = existing.get(key);
    if (at === undefined) {
      result.push({ ...checked, actualizado_por: operator, actualizado: now });
      plan.nuevas.push({ fila, label: rowLabel(checked as CatalogRow) });
      continue;
    }
    const before = current[at];
    const detalle = describeRowChange(before, checked as CatalogRow);
    if (!detalle.length) {
      plan.sinCambios++;
      continue;
    }
    result[at] = { ...checked, actualizado_por: operator, actualizado: now };
    plan.cambios.push({ fila, label: rowLabel(checked as CatalogRow), detalle });
  }
  plan.noIncluidas = current.filter((r) => !seen.has(rowKey(r))).length;
  return plan;
}
