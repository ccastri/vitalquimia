// Familia de color de cada producto, estable por `slug`: el mismo producto lleva el mismo tono
// en la grilla (pastel), en el carrusel y en la cabecera de su ficha (vivo). Así la transición
// tarjeta → ficha se lee como un solo objeto que crece.
export type Tone = {
  /** Fondo pastel de la tarjeta de la grilla. */
  bg: string;
  /** Botón secundario sobre la tarjeta pastel. */
  btn: string;
  /** Tono vivo de la misma familia: carrusel y cabecera de la ficha. */
  vivid: string;
};

const tones: Tone[] = [
  { bg: "#F6E6D9", btn: "#F2DEC9", vivid: "#F2B48E" }, // durazno · albaricoque
  { bg: "#F4DFDC", btn: "#F1D4CF", vivid: "#EBA7A2" }, // rosa arena · rosa
  { bg: "#F7EEDB", btn: "#F2E5C8", vivid: "#F0C978" }, // vainilla · miel
  { bg: "#EFE2D5", btn: "#E8D5C3", vivid: "#D8AF8C" }, // arena · caramelo
  { bg: "#F5DFD8", btn: "#F0D1C7", vivid: "#E79C8C" }, // rubor · coral terracota
  { bg: "#F0EEDD", btn: "#E6E2C6", vivid: "#C5C495" }, // miel clara · salvia
];

export function toneOf(slug: string): Tone {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tones[h % tones.length];
}

/** Nombre de la transición compartida tarjeta → ficha (único por producto y por página). */
export const morphName = (slug: string) => `producto-${slug}`;
