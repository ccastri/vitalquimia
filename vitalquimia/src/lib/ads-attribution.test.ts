import { describe, expect, it } from "vitest";
import { fromMeta, realByCampaign } from "./ads-attribution";
import type { Order } from "./orders-shared";

const order = (id: string, estado: Order["estado"], subtotal: number, atribucion?: Order["atribucion"]): Order => ({
  id,
  tipo: "pedido",
  creado: "2026-12-01T15:00:00.000Z",
  estado,
  cliente: { nombre: "Cliente Prueba", celular: "3000000000", departamento: "Antioquia", ciudad: "Medellín", direccion: "", barrio: "", notas: "" },
  items: [],
  subtotal,
  envioGratis: false,
  pago: "contraentrega",
  atribucion,
});

describe("atribución a campañas (spec 001 CA-8)", () => {
  it("reconoce visitas de Meta por utm_id, fbclid o fuente", () => {
    expect(fromMeta(order("1", "nuevo", 0, { utm_source: "instagram" }))).toBe(true);
    expect(fromMeta(order("2", "nuevo", 0, { fbclid: "abc" }))).toBe(true);
    expect(fromMeta(order("3", "nuevo", 0, { utm_source: "google" }))).toBe(false);
    expect(fromMeta(order("4", "nuevo", 0))).toBe(false);
  });

  it("cuenta ventas confirmadas por campaña, por id o por nombre, y aparte las sin campaña", () => {
    const camps = [{ id: "111", nombre: "VENTAS_DAMA_202612" }];
    const r = realByCampaign(
      [
        order("a", "confirmado", 100, { utm_id: "111" }),
        order("b", "entregado", 50, { utm_source: "fb", utm_campaign: "ventas_dama_202612" }),
        order("c", "nuevo", 70, { utm_id: "111" }),
        order("d", "cancelado", 90, { utm_id: "111" }),
        order("e", "confirmado", 30, { fbclid: "x" }),
      ],
      camps,
    );
    expect(r.porCampana.get("111")).toEqual({ pedidos: 3, vendidos: 2, ventas: 150 });
    expect(r.sinCampana).toEqual({ pedidos: 1, vendidos: 1, ventas: 30 });
    expect(r.total).toEqual({ pedidos: 4, vendidos: 3, ventas: 180 });
  });
});
