import { applyPalette, quantize } from 'gifenc';

// Fixed to the image coordinates so the pattern stays still between frames.
const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function exactPalette(rgba: Uint8ClampedArray) {
  const palette: number[][] = [];
  const colors = new Map<number, number>();
  const indexed = new Uint8Array(rgba.length / 4);

  for (let i = 0; i < indexed.length; i++) {
    const offset = i * 4;
    const r = rgba[offset], g = rgba[offset + 1], b = rgba[offset + 2];
    const rgb = (r << 16) | (g << 8) | b;
    let index = colors.get(rgb);
    if (index === undefined) {
      if (palette.length === 256) return null;
      index = palette.length;
      colors.set(rgb, index);
      palette.push([r, g, b]);
    }
    indexed[i] = index;
  }

  return { palette, indexed };
}

export function indexGifFrame(rgba: Uint8ClampedArray, width: number) {
  const exact = exactPalette(rgba);
  if (exact) return exact;

  const palette = quantize(rgba, 256);
  const indexed = applyPalette(rgba, palette);

  // Look for a second palette color on the opposite side of the source color.
  const reflected = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < indexed.length; i++) {
    const offset = i * 4;
    const base = palette[indexed[i]];
    for (let channel = 0; channel < 3; channel++) {
      reflected[offset + channel] = 2 * rgba[offset + channel] - base[channel];
    }
  }
  const alternate = applyPalette(reflected, palette);

  for (let i = 0; i < indexed.length; i++) {
    if (alternate[i] === indexed[i]) continue;
    const base = palette[indexed[i]], other = palette[alternate[i]];
    const dr = other[0] - base[0], dg = other[1] - base[1], db = other[2] - base[2];
    // Avoid conspicuous dots where the palette only offers a distant alternative.
    if (Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)) > 32) continue;

    const offset = i * 4;
    const projection = (rgba[offset] - base[0]) * dr + (rgba[offset + 1] - base[1]) * dg + (rgba[offset + 2] - base[2]) * db;
    const distance = dr * dr + dg * dg + db * db;
    const x = i % width, y = Math.floor(i / width);
    const threshold = (BAYER_4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
    if (projection > threshold * distance) indexed[i] = alternate[i];
  }

  return { palette, indexed };
}
