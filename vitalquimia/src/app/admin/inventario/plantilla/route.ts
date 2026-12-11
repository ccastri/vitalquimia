import { requireOperatorInfo } from "@/lib/admin-session";
import { loadInventory } from "@/lib/inventory";
import { stockEnabled } from "@/lib/stock";
import { countTemplate } from "@/lib/stock-excel";

/** Plantilla de conteo físico con todas las presentaciones y sus unidades actuales (solo admin, spec 002 CA-11). */
export async function GET() {
  const op = await requireOperatorInfo();
  if (op.role !== "admin") return new Response("Solo un administrador puede descargar la plantilla de conteo.", { status: 403 });
  if (!stockEnabled()) return new Response("La tabla de pedidos no está configurada.", { status: 503 });
  const { rows } = await loadInventory();
  const file = await countTemplate(rows);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="conteo-vitalquimia-${date}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
