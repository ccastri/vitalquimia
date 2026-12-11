import { describe, expect, it } from "vitest";
import { withBottle } from "./products";
import { applyStock } from "./stock";

const product = withBottle({
  slug: "khamrah",
  name: "Khamrah",
  house: "Lattafa",
  gender: "Unisex",
  category: "Perfume",
  isNew: false,
  variants: [
    { id: "100-ml-caja", label: "100 ml · Caja", ml: 100, presentation: "Caja", price: 150000 },
    { id: "100-ml-cofre", label: "100 ml · Cofre", ml: 100, presentation: "Cofre", price: 190000 },
    { id: "30-ml", label: "30 ml", ml: 30, presentation: null, price: 60000, soldOut: true },
  ],
});

describe("applyStock (spec 002)", () => {
  it("CA-8: 0 unidades = agotado; con unidades o sin control queda como estaba", () => {
    const [p] = applyStock([product], new Map([["khamrah/100-ml-caja", 0], ["khamrah/100-ml-cofre", 4]]));
    expect(p.variants[0].soldOut).toBe(true);
    expect(p.variants[1].soldOut).toBeUndefined();
    expect(p.variants[2].soldOut).toBe(true); // marca manual se respeta
  });
  it("CA-1: sin stock registrado no cambia nada", () => {
    expect(applyStock([product], new Map())).toEqual([product]);
  });
});
