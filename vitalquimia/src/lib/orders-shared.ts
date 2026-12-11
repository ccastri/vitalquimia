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

/** Estados en los que el pedido todavía se puede editar (productos, entrega, pago). */
export const EDITABLE_STATES: readonly OrderState[] = ["nuevo", "confirmado", "sin_respuesta"];

/** Transportadoras habituales en Colombia; "Otra" deja escribir el nombre en la guía. */
export const CARRIERS = ["Servientrega", "Interrapidísimo", "Coordinadora", "Envía", "TCC", "Mensajero propio", "Otra"] as const;

/** Datos del despacho, se piden al mover el pedido a "Enviado". */
export type Shipment = { transportadora: string; guia: string };

/** Nota interna u otra novedad del pedido que no es cambio de estado (solo la ve el equipo). */
export type LogEntry = { tipo: "nota" | "edicion"; texto: string; por: string; en: string };

/** Un cambio de estado: quién (operador, o "cliente" al crear el pedido) y cuándo. */
export type StateEvent = { estado: OrderState; por: string; en: string };

/**
 * De dónde llegó el cliente (última visita con UTM o clic de anuncio, hasta 30 días antes) y los
 * identificadores del Píxel. Sirve para el ROAS real por campaña en /admin/campanas y para la API de
 * Conversiones. `ip`, `ua`, `fbp` y `fbc` se borran al anonimizar el pedido.
 */
export type Attribution = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  /** Id de la campaña de Meta ({{campaign.id}} en los parámetros de URL del anuncio). */
  utm_id?: string;
  fbclid?: string;
  /** Página donde aterrizó y cuándo. */
  landing?: string;
  visita?: string;
  fbp?: string;
  fbc?: string;
  ip?: string;
  ua?: string;
};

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
  /** "web": checkout de la tienda. "manual": registrado por un operador (p. ej. llegó por WhatsApp). */
  origen?: "web" | "manual";
  actualizado?: string;
  actualizadoPor?: string;
  /** Todos los cambios de estado, del más antiguo al más reciente (empieza con "nuevo"). */
  historial?: StateEvent[];
  /** Notas internas y ediciones, del más antiguo al más reciente. */
  bitacora?: LogEntry[];
  envio?: Shipment;
  /** Sube con cada cambio: una edición solo se guarda si nadie cambió el pedido mientras tanto. */
  version?: number;
  atribucion?: Attribution;
  /**
   * Unidades que este pedido descontó del stock al confirmarse (spec 002). Presente = descontado; se quita al
   * devolverlas. Los pedidos confirmados antes del stock no lo tienen y no devuelven nada al cancelarse.
   */
  stock?: { sku: string; cantidad: number }[];
  /** Fecha en que la compra se envió a Meta (API de Conversiones); evita enviarla dos veces. */
  metaCompra?: string;
  /** Fecha en que se borraron los datos personales (por plazo de conservación o a pedido del cliente). */
  anonimizado?: string;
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

/** Estados en los que el pedido terminó: solo estos se anonimizan al vencer el plazo de conservación. */
export const CLOSED_STATES: readonly OrderState[] = ["entregado", "cancelado", "sin_respuesta"];
