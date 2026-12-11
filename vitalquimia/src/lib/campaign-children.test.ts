import { describe, expect, it } from "vitest";
import { conCambios, contar, dejaSinNada, efectivoLocal, salud, textoPausa, type Estructura } from "./campaign-children";

// Datos inventados: una campaña con dos conjuntos y tres anuncios.
const base = (): Estructura => ({
  conjuntos: [
    { id: "c1", status: "ACTIVE", efectivo: "ACTIVE" },
    { id: "c2", status: "PAUSED", efectivo: "PAUSED" },
    { id: "c3", status: "ARCHIVED", efectivo: "ARCHIVED" },
  ],
  anuncios: [
    { id: "a1", conjunto: "c1", status: "ACTIVE", efectivo: "ACTIVE" },
    { id: "a2", conjunto: "c1", status: "PAUSED", efectivo: "PAUSED" },
    { id: "a3", conjunto: "c2", status: "ACTIVE", efectivo: "ADSET_PAUSED" },
    { id: "a4", conjunto: "c3", status: "DELETED", efectivo: "DELETED" },
  ],
});

describe("contar", () => {
  it("cuenta encendidos e ignora archivados y borrados", () => {
    const h = contar(base());
    expect(h).toEqual({ conjuntos: { total: 2, encendidos: 1 }, anuncios: { total: 3, encendidos: 2 } });
    expect(textoPausa(h)).toBe("1 conjunto y 1 anuncio");
  });
});

describe("salud (CA-5)", () => {
  it("sale si hay un anuncio encendido en un conjunto encendido", () => {
    expect(salud("ACTIVE", "ACTIVE", base())).toEqual({ sale: true, motivo: "Saliendo", nivel: null });
  });
  it("campaña en pausa", () => expect(salud("PAUSED", "PAUSED", base()).nivel).toBe("campaña"));
  it("anuncios en pausa", () => {
    const e = base();
    e.anuncios[0].status = "PAUSED";
    expect(salud("ACTIVE", "ACTIVE", e)).toMatchObject({ sale: false, nivel: "anuncios", motivo: "Sus anuncios están en pausa" });
  });
  it("conjuntos en pausa", () => {
    const e = base();
    e.conjuntos[0].status = "PAUSED";
    expect(salud("ACTIVE", "ACTIVE", e)).toMatchObject({ sale: false, nivel: "conjuntos" });
  });
  it("en revisión o rechazado", () => {
    const e = base();
    e.anuncios[0].efectivo = "PENDING_REVIEW";
    expect(salud("ACTIVE", "ACTIVE", e).motivo).toBe("Anuncios en revisión de Meta");
    e.anuncios[0].efectivo = "DISAPPROVED";
    expect(salud("ACTIVE", "ACTIVE", e).motivo).toBe("Anuncio rechazado por Meta");
  });
  it("sin anuncios", () => expect(salud("ACTIVE", "ACTIVE", { conjuntos: [], anuncios: [] }).motivo).toBe("No tiene anuncios"));
});

describe("efectivoLocal", () => {
  it("manda el interruptor propio y luego los de arriba", () => {
    expect(efectivoLocal("PAUSED", "ACTIVE", "ACTIVE", "ACTIVE")).toBe("PAUSED");
    expect(efectivoLocal("ACTIVE", "ACTIVE", "PAUSED", "ACTIVE")).toBe("CAMPAIGN_PAUSED");
    expect(efectivoLocal("ACTIVE", "ACTIVE", "ACTIVE", "PAUSED")).toBe("ADSET_PAUSED");
  });
  it("recién encendido se muestra activo; revisión se respeta", () => {
    expect(efectivoLocal("ACTIVE", "PAUSED", "ACTIVE", "ACTIVE")).toBe("ACTIVE");
    expect(efectivoLocal("ACTIVE", "PENDING_REVIEW", "ACTIVE")).toBe("PENDING_REVIEW");
  });
});

describe("dejaSinNada (CA-4)", () => {
  it("avisa al pausar el único anuncio que sale", () => expect(dejaSinNada("ACTIVE", base(), "anuncio", "a1")).toBe(true));
  it("avisa al pausar el único conjunto encendido", () => expect(dejaSinNada("ACTIVE", base(), "conjunto", "c1")).toBe(true));
  it("no avisa si queda otro encendido", () => {
    const e = base();
    e.anuncios[1].status = "ACTIVE";
    expect(dejaSinNada("ACTIVE", e, "anuncio", "a1")).toBe(false);
  });
  it("no avisa si la campaña ya está en pausa", () => expect(dejaSinNada("PAUSED", base(), "anuncio", "a1")).toBe(false));
});

describe("conCambios", () => {
  it("aplica el cambio local solo mientras Meta muestre el valor de antes", () => {
    const e = conCambios(base(), { a2: { antes: "PAUSED", ahora: "ACTIVE" }, a1: { antes: "PAUSED", ahora: "ACTIVE" } });
    expect(e.anuncios.find((a) => a.id === "a2")!.status).toBe("ACTIVE");
    expect(e.anuncios.find((a) => a.id === "a1")!.status).toBe("ACTIVE"); // ya estaba así
  });
});
