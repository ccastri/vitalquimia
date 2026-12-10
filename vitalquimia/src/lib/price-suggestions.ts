// Precios sugeridos: un Excel con «nombre del perfume + precio» (p. ej. «Vitalquimia SAS.xlsx») se
// cruza con el catálogo y queda como sugerencia. No cambia ningún precio de la tienda: un
// administrador revisa cada sugerencia y la aprueba o la descarta en /admin.
import "server-only";
import ExcelJS from "exceljs";
import { rowKey, type CatalogRow, type PriceSuggestion } from "./catalog-rows";

export type ListItem = { fila: number; nombre: string; precio: number };

const cellText = (c: ExcelJS.Cell) => {
  const v = c.value as unknown;
  if (v && typeof v === "object") {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: string };
    return String(o.result ?? o.richText?.map((t) => t.text).join("") ?? o.text ?? "").trim();
  }
  return String(v ?? "").trim();
};

/** Columna del nombre y del precio de venta: «Perfume»/«Nombre…» y «precio»/«Precio Venta Sugerido (PVP)». */
const NAME = /^(perfume|producto|nombre|fragancia|referencia|tipo de producto)/i;
// «Precio Venta Sugerido (PVP)» antes que un «precio» suelto; nunca «Precio Proveedor» ni «Margen … Sugerido».
const SUGGESTED_PRICE = /^precio\b.*(sugerido|pvp|venta)/i;
const PLAIN_PRICE = /^precio( de venta)?$/i;

/**
 * Lee todas las hojas y toma las filas con nombre y precio. Acepta precios como número o como texto
 * («$142.900», «142,900»). Las filas de título, totales o secciones se ignoran solas.
 */
export async function readSuggestionFile(data: ArrayBuffer): Promise<{ items: ListItem[] } | { error: string }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data);
  } catch {
    return { error: "No se pudo leer el archivo. Guárdalo como Excel (.xlsx) y vuelve a subirlo." };
  }
  const items: ListItem[] = [];
  wb.eachSheet((ws) => {
    let cols: { name: number; price: number } | null = null;
    ws.eachRow((row, n) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (c, i) => (cells[i] = cellText(c)));
      if (!cols) {
        const name = cells.findIndex((h) => h && NAME.test(h));
        let price = cells.findIndex((h) => h && SUGGESTED_PRICE.test(h));
        if (price < 0) price = cells.findIndex((h) => h && PLAIN_PRICE.test(h));
        if (name > 0 && price > 0) cols = { name, price };
        return;
      }
      const nombre = (cells[cols.name] ?? "").replace(/\s+/g, " ").trim();
      const precio = Number((cells[cols.price] ?? "").replace(/\.0+$/, "").replace(/[^\d]/g, ""));
      if (nombre && precio >= 1000 && !/^(promedio|total)/i.test(nombre)) items.push({ fila: n, nombre: nombre.slice(0, 160), precio });
    });
  });
  if (!items.length) {
    return { error: "No encontré filas con nombre y precio. La primera fila debe tener una columna «Perfume» (o «Nombre») y otra «precio»." };
  }
  return { items };
}

// ---------------------------------------------------------------- cruce de nombres

const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Cofre / Caja dentro del nombre de la lista («Haya Cofre (Lattafa)»). */
const kind = (s: string) => (/\bcofre\b/i.test(s) ? "Cofre" : /\bcaja\b/i.test(s) ? "Caja" : "");

/** Nombre sin casa entre paréntesis, sin «Cofre/Caja» y sin espacios: «9 PM (Afnan)» y «9PM» quedan iguales. */
const core = (s: string) =>
  plain(s.replace(/\(.*?\)/g, " "))
    .replace(/\b(cofre|caja|en|by lattafa|dama)\b/g, " ")
    .replace(/\s+/g, "");

const isKit = (s: string) => /^(kit|set)\b/i.test(s.trim());

/** Palabras que distinguen un kit de otro (se ignoran «kit», «ml», «perfume»…). */
const kitWords = (s: string) =>
  new Set(
    plain(s.replace(/\b(kit|set|perfume|de|y|ml|amor|amistad|unidades|unid|x|mini)\b/gi, " "))
      .split(" ")
      .filter(Boolean)
      .map((t) => (t === "vainilla" ? "vanilla" : t.replace(/s$/, ""))),
  );

/**
 * Nombres del catálogo que la lista escribe distinto. Se muestran al revisar («según la lista: …»),
 * así que el administrador ve el cruce antes de aprobar.
 */
const ALIAS: Record<string, string> = {
  "eter-rose": "armafeternrose",
  "beach-of-party": "beachparty",
  "liquid-burn": "liquidbrun",
  yara: "yarapink",
  asad: "asadblack",
};

export type MatchResult = {
  /** Sugerencia por presentación del catálogo (rowKey). */
  matched: Map<string, { precio: number; nombreLista: string; fila: number }>;
  /** Presentaciones del catálogo que no aparecen en la lista. */
  sinSugerencia: CatalogRow[];
  /** Filas de la lista que no son de ningún producto del catálogo. */
  noEnCatalogo: number;
};

export function matchSuggestions(rows: CatalogRow[], items: ListItem[]): MatchResult {
  const matched: MatchResult["matched"] = new Map();
  const sinSugerencia: CatalogRow[] = [];
  const used = new Set<number>();
  const perfumes = items.map((l, i) => ({ l, i, k: core(l.nombre) })).filter((x) => !isKit(x.l.nombre));
  const kits = items.map((l, i) => ({ l, i, w: kitWords(l.nombre) })).filter((x) => isKit(x.l.nombre));

  for (const r of rows) {
    let hit: { l: ListItem; i: number } | undefined;
    if (r.tipo === "Kit" || isKit(r.nombre)) {
      // El id del kit trae su contenido completo («kit-crema-splash-mantequilla-perfumero-asad»).
      const a = kitWords(`${r.nombre} ${r.id.replace(/-/g, " ")}`);
      const scored = kits
        .map((x) => {
          const inter = [...a].filter((t) => x.w.has(t)).length;
          return { ...x, s: inter / new Set([...a, ...x.w]).size };
        })
        .sort((x, y) => y.s - x.s);
      if (scored[0] && scored[0].s >= 0.5 && (!scored[1] || scored[0].s > scored[1].s)) hit = scored[0];
    } else {
      const key = ALIAS[r.id] ?? core(r.nombre);
      const casa = core(r.casa);
      const cands = perfumes.filter(({ k }) => k === key || k === casa + key || (key.length > 4 && k.endsWith(key)));
      let pick = cands.filter(({ l }) => kind(l.nombre) === (r.presentacion || ""));
      if (!pick.length) pick = cands.filter(({ l }) => !kind(l.nombre) || !r.presentacion);
      if (!pick.length && cands.length === 1) pick = cands;
      if (pick.length === 1) hit = pick[0];
    }
    if (hit) {
      used.add(hit.i);
      matched.set(rowKey(r), { precio: hit.l.precio, nombreLista: hit.l.nombre, fila: hit.l.fila });
    } else sinSugerencia.push(r);
  }
  return { matched, sinSugerencia, noEnCatalogo: items.length - used.size };
}

/** Sugerencias que siguen pendientes: la presentación existe y el precio sugerido es distinto del actual. */
export function pendingSuggestions(rows: CatalogRow[], sugeridos: Record<string, PriceSuggestion> | undefined) {
  if (!sugeridos) return [];
  const byKey = new Map(rows.map((r) => [rowKey(r), r]));
  return Object.entries(sugeridos)
    .map(([key, s]) => ({ key, s, row: byKey.get(key) }))
    .filter((x): x is { key: string; s: PriceSuggestion; row: CatalogRow } => !!x.row && String(x.s.precio) !== x.row.precio);
}
