#!/usr/bin/env node
// Syncs a folder of product photos (e.g. a Drive folder, downloaded) with the catalog in S3.
//
//   pnpm fotos:sincronizar -- --carpeta ~/Downloads/fotos-hd [--prueba] [--no-ocultar]
//
// - Each photo is matched to a catalog row by its file name: "Khamrah Cofre (Lattafa).webp"
//   → product "Khamrah", presentation "Cofre". Brand names in parentheses and repeated
//   extensions ("x.jpg.webp") are ignored. A name without Caja/Cofre/Bolso matches the row
//   without a presentation, or every presentation of the product if it has none.
// - Matched photos are converted to WebP (max 1200 px), uploaded to S3 under
//   productos/<id>/, set as the row's photo, and the row is made visible.
// - Every other row is hidden (activo = NO) so the store only shows products with a new photo.
//   Nothing is deleted; --no-ocultar leaves the other rows as they are.
// - Edits the catalog JSON in S3 directly (keeps changes made in /admin) and refuses to save
//   if someone changed it meanwhile.
//
// Needs S3_BUCKET, S3_PUBLIC_URL, AWS_REGION and AWS credentials (read from .env.local).
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const ROOT = path.resolve(import.meta.dirname, "..");
// sharp ships with Next.js; load it from there instead of adding another dependency.
const sharp = createRequire(realpathSync(path.join(ROOT, "node_modules/next/package.json")))("sharp");

const IMAGE_EXT = /\.(png|jpe?g|webp|avif|gif|heic)$/i;
const PRESENTATIONS = ["Cofre", "Caja", "Bolso"];
// Names in the photo folder that differ from the catalog name.
const ALIASES = {
  "9 am": "9am",
  "9 pm": "9pm",
  "armaf etern rose": "eter rose",
  "etern rose": "eter rose",
  "beach party": "beach of party",
  "musamam white intense": "musaman white intense",
  "victoria by": "victoria",
  "asad black": "asad",
  "yara pink": "yara",
  "habik dama": "habik",
  "amber oud ultra violet": "ultra violet",
  "amber oud aqua dubai": "aqua dubai",
};

const { values: args } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    carpeta: { type: "string" },
    prueba: { type: "boolean", default: false },
    "no-ocultar": { type: "boolean", default: false },
  },
});

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

const plain = (s) =>
  String(s)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, " ")
    .replace(/&/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const slugify = (s) => plain(s).replace(/ /g, "-");

/** "Khamrah Cofre (Lattafa).jpg.webp" → { name: "khamrah", presentation: "Cofre" } */
function parsePhotoName(file) {
  let base = file;
  while (IMAGE_EXT.test(base)) base = base.replace(IMAGE_EXT, "");
  const all = plain(base);
  const presentation = PRESENTATIONS.find((p) => new RegExp(`\\b${p.toLowerCase()}\\b`).test(all)) ?? null;
  let name = plain(base.replace(/\([^)]*\)/g, " ").replace(/-/g, " "));
  name = name.replace(/\b(cofre|caja|bolso|en|lattafa)\b/g, " ").replace(/\s+/g, " ").trim();
  for (const [from, to] of Object.entries(ALIASES)) {
    if (name === from || name.startsWith(`${from} `)) name = to + name.slice(from.length);
  }
  return { name, presentation };
}

// ------------------------------------------------------------------ config
if (!args.carpeta) fail('Falta --carpeta "ruta/a/las/fotos"');
const { S3_BUCKET: bucket, S3_PUBLIC_URL, AWS_REGION } = process.env;
if (!bucket || !S3_PUBLIC_URL || !AWS_REGION) fail("Define S3_BUCKET, S3_PUBLIC_URL y AWS_REGION en .env.local (ver README).");
const publicBase = S3_PUBLIC_URL.replace(/\/+$/, "");
const catalogKey = process.env.S3_CATALOG_KEY || "catalogo/catalogo.json";
const s3 = new S3Client({ region: AWS_REGION, forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true" });

// ------------------------------------------------------------------ read catalog
const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: catalogKey })).catch((e) => {
  fail(`No se pudo leer s3://${bucket}/${catalogKey}: ${e.message}. ¿Ejecutaste "aws sso login"?`);
});
const etag = res.ETag;
const catalog = JSON.parse(await res.Body.transformToString());
const rows = catalog.rows;
console.log(`Catálogo en S3: ${rows.length} filas.`);

// ------------------------------------------------------------------ match photos
const dir = path.resolve(args.carpeta.replace(/^~(?=$|\/)/, process.env.HOME ?? "~"));
const files = (await readdir(dir)).filter((f) => IMAGE_EXT.test(f) && !f.startsWith("."));
console.log(`Carpeta: ${files.length} imágenes.`);

const byName = new Map();
for (const row of rows) {
  for (const key of [plain(row.nombre), plain(row.id.replace(/-/g, " "))]) {
    if (!byName.has(key)) byName.set(key, []);
    if (!byName.get(key).includes(row)) byName.get(key).push(row);
  }
}

const assigned = new Map(); // row → photo file
const unmatched = [];
for (const file of files) {
  const { name, presentation } = parsePhotoName(file);
  const productRows = byName.get(name);
  if (!productRows) {
    unmatched.push(file);
    continue;
  }
  let target = presentation
    ? productRows.filter((r) => r.presentacion === presentation)
    : productRows.filter((r) => !r.presentacion);
  if (!target.length) target = productRows.length === 1 || !presentation ? productRows : [];
  if (!target.length) {
    unmatched.push(`${file} (el producto no tiene presentación ${presentation})`);
    continue;
  }
  for (const row of target) {
    if (assigned.has(row)) console.warn(`  ! ${row.nombre} ${row.presentacion}: ${file} reemplaza a ${assigned.get(row)}`);
    assigned.set(row, file);
  }
}

// ------------------------------------------------------------------ upload + update rows
async function exists(key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch {
    return false;
  }
}

const now = new Date().toISOString();
const errors = [];
let uploaded = 0;
for (const [row, file] of assigned) {
  try {
    const webp = await sharp(await readFile(path.join(dir, file)))
      .rotate()
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
    const hash = createHash("sha256").update(webp).digest("hex").slice(0, 10);
    // Ruta corta y solo con [a-z0-9-] para que la URL nunca se rompa.
    const key = `productos/${slugify(row.id).slice(0, 60)}/${slugify(row.presentacion || "unico").slice(0, 20)}-${hash}.webp`;
    if (!args.prueba && !(await exists(key))) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: webp,
          ContentType: "image/webp",
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      uploaded++;
    }
    row.foto = `${publicBase}/${key}`;
    row.activo = "SI";
    row.actualizado_por = "sincronizar-fotos";
    row.actualizado = now;
  } catch (error) {
    errors.push(`${file}: ${error.message}`);
  }
  process.stdout.write(".");
}
process.stdout.write("\n");

const hidden = [];
if (!args["no-ocultar"]) {
  for (const row of rows) {
    if (assigned.has(row)) continue;
    if (row.activo !== "NO") {
      row.activo = "NO";
      row.actualizado_por = "sincronizar-fotos";
      row.actualizado = now;
    }
    hidden.push(row);
  }
}

// ------------------------------------------------------------------ save
if (errors.length) fail(`No se guardó el catálogo porque hubo errores:\n  ${errors.join("\n  ")}`);
const label = (r) => `${r.nombre}${r.presentacion ? ` · ${r.presentacion}` : ""}${r.ml ? ` · ${r.ml} ml` : ""}`;
const report = [
  `Sincronización de fotos — ${now}`,
  "",
  `Visibles con foto nueva (${assigned.size}):`,
  ...[...assigned].map(([r, f]) => `  ${label(r)}  ←  ${f}`),
  "",
  `Ocultos, falta foto (${hidden.length}):`,
  ...hidden.map((r) => `  ${label(r)}`),
  "",
  `Fotos sin producto en el catálogo (${unmatched.length}):`,
  ...unmatched.map((f) => `  ${f}`),
].join("\n");
await writeFile(path.join(ROOT, "fotos-faltantes.txt"), `${report}\n`);

if (!args.prueba) {
  catalog.updatedAt = now;
  catalog.updatedBy = "sincronizar-fotos";
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: catalogKey,
        Body: JSON.stringify(catalog, null, 1),
        ContentType: "application/json; charset=utf-8",
        CacheControl: "no-store",
        IfMatch: etag,
      }),
    );
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 412) fail("Alguien cambió el catálogo mientras corría el script. Vuelve a ejecutarlo.");
    throw error;
  }
}

console.log(`
✓ Sincronización ${args.prueba ? "simulada (no se subió nada)" : "completa"}
  Filas visibles con foto nueva:   ${assigned.size}
  Fotos subidas a S3:              ${args.prueba ? "—" : uploaded}
  Filas ocultas (sin foto):        ${args["no-ocultar"] ? "no se ocultó nada" : hidden.length}
  Fotos sin producto:              ${unmatched.length}${unmatched.length ? `\n    - ${unmatched.join("\n    - ")}` : ""}
  Detalle completo:                fotos-faltantes.txt
`);
