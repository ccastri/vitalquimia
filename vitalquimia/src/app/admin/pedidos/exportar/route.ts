import ExcelJS from "exceljs";
import type { NextRequest } from "next/server";
import { requireOperatorInfo } from "@/lib/admin-session";
import { listOrdersSince, ordersEnabled } from "@/lib/orders";
import { STATE_LABEL } from "@/lib/orders-shared";

/**
 * Pedidos de los últimos N días en Excel, para contabilidad. Lleva datos personales de clientes:
 * solo para administradores, y el archivo no debe compartirse fuera del equipo.
 */
export async function GET(request: NextRequest) {
  const op = await requireOperatorInfo();
  if (op.role !== "admin") return new Response("Solo un administrador puede exportar pedidos.", { status: 403 });
  if (!ordersEnabled()) return new Response("La tabla de pedidos no está configurada.", { status: 503 });

  const dias = Math.min(366, Math.max(1, Number(request.nextUrl.searchParams.get("dias")) || 30));
  const since = new Date(Date.now() - dias * 86_400_000);
  const orders = (await listOrdersSince(since.toISOString())).reverse(); // del más antiguo al más reciente

  const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
  const wb = new ExcelJS.Workbook();
  wb.creator = "Vitalquimia";

  const ws = wb.addWorksheet("Pedidos", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Número", key: "id", width: 17 },
    { header: "Fecha", key: "fecha", width: 17 },
    { header: "Estado", key: "estado", width: 14 },
    { header: "Origen", key: "origen", width: 10 },
    { header: "Cliente", key: "nombre", width: 26 },
    { header: "Celular", key: "celular", width: 13 },
    { header: "Ciudad", key: "ciudad", width: 16 },
    { header: "Departamento", key: "departamento", width: 16 },
    { header: "Dirección", key: "direccion", width: 34 },
    { header: "Productos", key: "productos", width: 50 },
    { header: "Unidades", key: "unidades", width: 10 },
    { header: "Subtotal", key: "subtotal", width: 12 },
    { header: "Pago", key: "pago", width: 14 },
    { header: "Envío gratis", key: "envioGratis", width: 11 },
    { header: "Transportadora", key: "transportadora", width: 16 },
    { header: "Guía", key: "guia", width: 18 },
  ];
  for (const o of orders) {
    ws.addRow({
      id: o.id,
      fecha: fecha.format(new Date(o.creado)),
      estado: STATE_LABEL[o.estado],
      origen: o.origen === "manual" ? "A mano" : "Tienda",
      nombre: o.cliente.nombre,
      celular: o.cliente.celular,
      ciudad: o.cliente.ciudad,
      departamento: o.cliente.departamento,
      direccion: [o.cliente.direccion, o.cliente.barrio && `barrio ${o.cliente.barrio}`].filter(Boolean).join(", "),
      productos: o.items.map((i) => `${i.cantidad} × ${i.nombre} (${i.variante})`).join("; "),
      unidades: o.items.reduce((n, i) => n + i.cantidad, 0),
      subtotal: o.subtotal,
      pago: o.pago === "contraentrega" ? "Contra entrega" : o.pago,
      envioGratis: o.envioGratis ? "Sí" : "No",
      transportadora: o.envio?.transportadora ?? "",
      guia: o.envio?.guia ?? "",
    });
  }
  ws.getColumn("subtotal").numFmt = "#,##0";
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFDFBF0" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3A322D" } };
  ws.autoFilter = { from: "A1", to: "P1" };

  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  return new Response(new Uint8Array(await wb.xlsx.writeBuffer()), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="pedidos-vitalquimia-${dias}d-${date}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
