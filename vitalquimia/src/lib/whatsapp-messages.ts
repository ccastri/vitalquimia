// Textos de WhatsApp de la tienda. Dos intenciones distintas, dos mensajes distintos:
//   - Consulta ("¿Dudas?"): el cliente pregunta; no se guarda ningún pedido.
//   - Pedido: el cliente ya pidió desde el checkout; el mensaje lleva el número VQ-….
// Y el mensaje que el operador envía al cliente desde /admin/pedidos.
import type { OrderState } from "./orders-shared";
import { formatPrice } from "./site";

export type MessageLine = { qty: number; name: string; variant: string; total?: number };

const bullet = (l: MessageLine) => `• ${l.qty} × ${l.name} (${l.variant})${l.total ? ` — ${formatPrice(l.total)}` : ""}`;

/** Consulta antes de pedir: lista lo que está mirando, sin datos de entrega. */
export function inquiryMessage(lines: MessageLine[]) {
  if (!lines.length) return "Hola Vitalquimia, tengo una pregunta antes de hacer mi pedido.";
  return ["Hola Vitalquimia, tengo una pregunta antes de hacer mi pedido. Estoy mirando:", "", ...lines.map(bullet)].join(
    "\n",
  );
}

export type OrderSummary = {
  id: string | null;
  lines: MessageLine[];
  subtotal: number;
  envioGratis: boolean;
  pago: string;
  cliente: { nombre: string; celular: string; ciudad: string; departamento: string; direccion: string; barrio: string; notas: string };
};

/** Pedido completo para WhatsApp (con número si se guardó). */
export function orderMessage(o: OrderSummary) {
  const c = o.cliente;
  return [
    o.id ? `Hola Vitalquimia, hice el pedido N.º ${o.id}:` : "Hola Vitalquimia, quiero hacer este pedido:",
    "",
    ...o.lines.map(bullet),
    "",
    `Subtotal: ${formatPrice(o.subtotal)}`,
    `Envío: ${o.envioGratis ? "gratis" : "por confirmar"}`,
    `Forma de pago: ${o.pago}`,
    "",
    "Datos de entrega:",
    `Nombre: ${c.nombre}`,
    `Celular: ${c.celular}`,
    `Ciudad: ${c.ciudad}, ${c.departamento}`,
    `Dirección: ${c.direccion}${c.barrio ? `, barrio ${c.barrio}` : ""}`,
    c.notas ? `Indicaciones: ${c.notas}` : "",
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n")
    .trim();
}

/** Mensaje que el operador envía al cliente según el estado del pedido. */
export function customerMessage(
  o: {
    id: string;
    subtotal: number;
    envioGratis: boolean;
    cliente: { nombre: string; direccion: string; ciudad: string };
    envio?: { transportadora: string; guia: string };
  },
  lines: MessageLine[],
  estado: OrderState,
) {
  const name = o.cliente.nombre.split(" ")[0];
  const hello = `Hola ${name}, te escribimos de Vitalquimia`;
  switch (estado) {
    case "nuevo":
    case "sin_respuesta":
      return [
        `${hello}. Recibimos tu pedido N.º ${o.id}:`,
        "",
        ...lines.map(bullet),
        "",
        `Subtotal: ${formatPrice(o.subtotal)} · Envío: ${o.envioGratis ? "gratis" : "te lo confirmamos"}`,
        `Entrega: ${o.cliente.direccion}, ${o.cliente.ciudad}.`,
        "",
        "¿Confirmamos tu pedido para despacharlo?",
      ].join("\n");
    case "confirmado":
      return `${hello}. Tu pedido N.º ${o.id} está confirmado y lo estamos preparando. Te avisamos cuando salga.`;
    case "enviado":
      return [
        `${hello}. Tu pedido N.º ${o.id} ya va en camino a ${o.cliente.ciudad}.`,
        o.envio
          ? o.envio.transportadora === "Mensajero propio"
            ? "Lo lleva nuestro mensajero; te avisamos antes de llegar."
            : `Transportadora: ${o.envio.transportadora}${o.envio.guia ? ` · Guía: ${o.envio.guia}` : ""}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    case "entregado":
      return `${hello}. ¡Gracias por tu compra! Esperamos que disfrutes tu pedido N.º ${o.id}.`;
    case "cancelado":
      return `${hello}, sobre tu pedido N.º ${o.id}.`;
  }
}
