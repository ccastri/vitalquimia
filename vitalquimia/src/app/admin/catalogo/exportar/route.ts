import { requireOperator } from "@/lib/admin-session";
import { catalogToExcel } from "@/lib/catalog-excel";
import { readCatalog, s3Enabled } from "@/lib/s3";

/** Descarga el catálogo actual en Excel, para editarlo en masa y volver a cargarlo. */
export async function GET() {
  await requireOperator();
  if (!s3Enabled()) return new Response("S3 no está configurado.", { status: 503 });
  const catalog = await readCatalog();
  if (!catalog) return new Response("El catálogo todavía no está en S3.", { status: 404 });

  const file = await catalogToExcel(catalog.data.rows);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="catalogo-vitalquimia-${date}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
