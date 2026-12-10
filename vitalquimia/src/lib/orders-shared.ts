// Tipos y reglas de los pedidos que comparten el checkout (navegador) y el servidor.

/**
 * Un pedido nace como solicitud ("nuevo", que se muestra "Por confirmar"): el cliente pidió desde
 * el checkout, pero la venta existe cuando la tienda confirma con él por WhatsApp.
 *   Por confirmar → Confirmado → Enviado → Entregado
 *   Por confirmar → Sin respuesta (no contestó; se puede reactivar) | Cancelado
 * El valor guardado sigue siendo "nuevo" para no migrar los pedidos existentes.
 */
export const ORDER_STATES = ["nuevo", "confirmado", "enviado", "entregado", "sin_respuesta", "cancelado"] as const;
export type OrderState = (typeof ORDER_STATES)[number];

export const STATE_LABEL: Record<OrderState, string> = {
  nuevo: "Por confirmar",
  confirmado: "Confirmado",
  enviado: "Enviado",
  entregado: "Entregado",
  sin_respuesta: "Sin respuesta",
  cancelado: "Cancelado",
};

/** Horas sin confirmar a partir de las cuales un pedido se resalta en /admin/pedidos. */
export const STALE_HOURS = 24;

export type Delivery = {
  nombre: string;
  celular: string;
  departamento: string;
  ciudad: string;
  direccion: string;
  barrio: string;
  notas: string;
};

export type OrderLine = {
  slug: string;
  varianteId: string;
  nombre: string;
  variante: string;
  cantidad: number;
  /** Precio unitario en COP, tomado del catálogo del servidor al crear el pedido. */
  precio: number;
  total: number;
};

/** Un cambio de estado: quién (operador, o "cliente" al crear el pedido) y cuándo. */
export type StateEvent = { estado: OrderState; por: string; en: string };

export type Order = {
  id: string;
  tipo: "pedido";
  creado: string;
  estado: OrderState;
  cliente: Delivery;
  items: OrderLine[];
  subtotal: number;
  envioGratis: boolean;
  pago: string;
  actualizado?: string;
  actualizadoPor?: string;
  /** Todos los cambios de estado, del más antiguo al más reciente (empieza con "nuevo"). */
  historial?: StateEvent[];
};

/** Celular colombiano: 10 dígitos que empiezan por 3 (se aceptan espacios, guiones y +57). */
export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, "");
  return /^3\d{9}$/.test(digits) ? digits : null;
}

/** Errores de los datos de entrega, por campo. Vacío = válido. */
export function deliveryErrors(d: Delivery): Partial<Record<keyof Delivery, string>> {
  const next: Partial<Record<keyof Delivery, string>> = {};
  if (d.nombre.trim().length < 3) next.nombre = "Escribe tu nombre y apellido.";
  if (!normalizePhone(d.celular)) next.celular = "Escribe un celular de 10 dígitos, p. ej. 300 123 4567.";
  if (!d.departamento.trim()) next.departamento = "Escribe el departamento.";
  if (!d.ciudad.trim()) next.ciudad = "Escribe la ciudad o municipio.";
  if (d.direccion.trim().length < 5) next.direccion = "Escribe la dirección completa.";
  return next;
}
