import { timingSafeEqual, createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { applyRetention, ordersEnabled } from "@/lib/orders";

/**
 * Tarea diaria (vercel.json → crons): borra los datos personales de los pedidos cerrados que pasaron
 * el plazo de conservación (RETENCION_DIAS). Vercel la llama con `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = request.headers.get("authorization") ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  if (secret.length < 16 || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) {
    return new Response("No autorizado", { status: 401 });
  }
  if (!ordersEnabled()) return Response.json({ ok: false, error: "PEDIDOS_TABLE no está configurada." }, { status: 503 });
  const result = await applyRetention();
  console.log("[retencion]", result);
  return Response.json({ ok: true, ...result });
}
