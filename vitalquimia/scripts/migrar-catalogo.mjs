#!/usr/bin/env node
// One-time migration: Excel catalog + photos → S3.
//
//   pnpm migrar -- --excel "../Vitalquimia — Catálogo tienda.xlsx" [--fotos ~/Downloads/inventario_perfumes]
//                  [--reemplazar-fotos] [--forzar] [--prueba]
//
//   --excel             Excel exported from the "Vitalquimia — Catálogo tienda" sheet (required).
//   --fotos             Folder with extra photos (e.g. the "inventario_perfumes" Drive folder, downloaded).
//                       A photo is matched to a product when its file name equals the product name or id
//                       ("9AM Dive.png" → 9AM Dive). Used for rows without a photo.
//   --reemplazar-fotos  Use the --fotos photo even when the row already has one.
//   --forzar            Overwrite the catalog in S3 if it already exists (otherwise the script stops).
//   --prueba            Show what would happen without uploading anything.
//
// Needs S3_BUCKET, S3_PUBLIC_URL, AWS_REGION and AWS credentials (read from .env.local).
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import ExcelJS from "exceljs";
import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const COLUMNS = ["id", "nombre", "casa", "para", "tipo", "presentacion", "ml", "costo", "precio", "foto", "nuevo", "activo"];
const NUMERIC = new Set(["ml", "costo", "precio"]);
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const ROOT = path.resolve(import.meta.dirname, "..");

const { values: args } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"), // pnpm passes the "--" separator through
  options: {
    excel: { type: "string" },
    fotos: { type: "string" },
    "reemplazar-fotos": { type: "boolean", default: false },
    forzar: { type: "boolean", default: false },
    prueba: { type: "boolean", default: false },
  },
});

const slugify = (s) =>
  String(s)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

// ------------------------------------------------------------------ config
if (!args.excel) fail('Falta --excel "ruta/al/catalogo.xlsx"');
const { S3_BUCKET: bucket, S3_PUBLIC_URL, AWS_REGION } = process.env;
if (!args.prueba && (!bucket || !S3_PUBLIC_URL || !AWS_REGION)) {
  fail("Define S3_BUCKET, S3_PUBLIC_URL y AWS_REGION en .env.local (ver README).");
}
const publicBase = (S3_PUBLIC_URL ?? "https://<S3_PUBLIC_URL>").replace(/\/+$/, "");
const catalogKey = process.env.S3_CATALOG_KEY || "catalogo/catalogo.json";
const s3 = new S3Client({ region: AWS_REGION, forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true" });

// ------------------------------------------------------------------ read Excel
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(path.resolve(args.excel));
const sheet = workbook.worksheets[0];

const cellText = (cell) => {
  const v = cell.value;
  if (v == null) return "";
  if (typeof v === "number") return String(Math.round(v));
  if (typeof v === "object" && "result" in v) return String(v.result ?? "");
  if (typeof v === "object" && "text" in v) return String(v.text ?? ""); // hyperlinks
  if (typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("");
  return String(v).trim();
};

const header = [];
sheet.getRow(1).eachCell((cell, col) => (header[col] = slugify(cellText(cell))));
const missing = COLUMNS.filter((c) => !header.includes(c));
if (missing.length) fail(`El Excel no tiene las columnas: ${missing.join(", ")}`);

const rows = [];
sheet.eachRow((excelRow, n) => {
  if (n === 1) return;
  const row = {};
  for (const c of COLUMNS) {
    let value = cellText(excelRow.getCell(header.indexOf(c)));
    if (NUMERIC.has(c)) value = value.replace(/\.0+$/, "").replace(/[^\d]/g, "");
    row[c] = value;
  }
  if (!row.nombre) return;
  row.id = slugify(row.id || row.nombre);
  row.activo = /^(si|sí)$/i.test(row.activo) ? "SI" : "NO";
  row.nuevo = /^(si|sí)$/i.test(row.nuevo) ? "SI" : "NO";
  rows.push(row);
});
console.log(`Excel: ${rows.length} filas leídas.`);

// ------------------------------------------------------------------ extra photos (Drive folder)
const extraPhotos = new Map(); // slug of file name → absolute path
if (args.fotos) {
  const dir = path.resolve(args.fotos.replace(/^~(?=$|\/)/, process.env.HOME ?? "~"));
  for (const name of await readdir(dir)) {
    const ext = path.extname(name).toLowerCase();
    if (MIME[ext]) extraPhotos.set(slugify(path.basename(name, ext).replace(/_\d+$/, "")), path.join(dir, name));
  }
  console.log(`Carpeta de fotos: ${extraPhotos.size} imágenes.`);
}

// ------------------------------------------------------------------ upload photos
async function exists(key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

async function upload(file, key) {
  const contentType = MIME[path.extname(file).toLowerCase()];
  if (!contentType) throw new Error(`Formato no soportado: ${file}`);
  if (args.prueba || (await exists(key))) return `${publicBase}/${key}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: await readFile(file),
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  return `${publicBase}/${key}`;
}

const stats = { proyecto: 0, carpeta: 0, sinFoto: [], errores: [] };
const usedExtra = new Set();

for (const row of rows) {
  const extra = extraPhotos.get(slugify(row.nombre)) ?? extraPhotos.get(row.id);
  try {
    if (extra && (!row.foto || args["reemplazar-fotos"])) {
      const ext = path.extname(extra).toLowerCase();
      row.foto = await upload(extra, `productos/${slugify(row.id).slice(0, 60)}/${slugify(path.basename(extra, ext)).slice(0, 40)}${ext}`);
      usedExtra.add(extra);
      stats.carpeta++;
    } else if (row.foto.startsWith("/products/")) {
      const file = path.join(ROOT, "public", row.foto);
      // El nombre original puede traer espacios o tildes: se sanea para que la URL no se rompa.
      const ext = path.extname(file).toLowerCase();
      row.foto = await upload(file, `productos/${slugify(row.id).slice(0, 60)}/${slugify(path.basename(file, ext)).slice(0, 40)}${ext}`);
      stats.proyecto++;
    } else if (!row.foto) {
      stats.sinFoto.push(row.nombre);
    }
  } catch (error) {
    stats.errores.push(`${row.nombre}: ${error.message}`);
  }
  process.stdout.write(".");
}
process.stdout.write("\n");

// ------------------------------------------------------------------ write catalog JSON
const catalog = { rows, updatedAt: new Date().toISOString(), updatedBy: "migracion" };
if (args.prueba) {
  console.log("\n(prueba) No se subió nada. Primeras filas resultantes:");
  console.log(JSON.stringify(rows.slice(0, 2), null, 2));
} else {
  if (stats.errores.length) fail(`No se escribió el catálogo porque hubo errores:\n  ${stats.errores.join("\n  ")}`);
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: catalogKey,
        Body: JSON.stringify(catalog, null, 1),
        ContentType: "application/json; charset=utf-8",
        CacheControl: "no-store",
        ...(args.forzar ? {} : { IfNoneMatch: "*" }),
      }),
    );
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 412) {
      fail(`Ya existe un catálogo en s3://${bucket}/${catalogKey}. Usa --forzar para sobrescribirlo (se pierden los cambios hechos en /admin).`);
    }
    throw error;
  }
}

// ------------------------------------------------------------------ summary
console.log(`
✓ Migración ${args.prueba ? "simulada" : "completa"}
  Fotos del proyecto subidas:      ${stats.proyecto}
  Fotos de la carpeta --fotos:     ${stats.carpeta}
  Productos sin foto:              ${stats.sinFoto.length}${stats.sinFoto.length ? `\n    - ${stats.sinFoto.join("\n    - ")}` : ""}
  Fotos de la carpeta sin usar:    ${[...extraPhotos.values()].filter((f) => !usedExtra.has(f)).length}
  Catálogo:                        s3://${bucket ?? "<S3_BUCKET>"}/${catalogKey}
`);
if (stats.errores.length) console.log(`  Errores:\n    - ${stats.errores.join("\n    - ")}`);
