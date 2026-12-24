import { applyPalette } from 'gifenc';
import { describe, expect, it } from 'vitest';
import { indexGifFrame } from '../src/gallery/gifPalette';

describe('GIF colors', () => {
  it.each([1, 2, 256])('round-trips all RGB values in a %i-color frame', count => {
    const rgba = new Uint8ClampedArray(count * 2 * 4);
    for (let i = 0; i < count * 2; i++) rgba.set([i % count, 57, 89, 255], i * 4);

    const { palette, indexed } = indexGifFrame(rgba, count);
    expect(palette).toHaveLength(count);
    indexed.forEach((index, i) => expect(palette[index]).toEqual([i % count, 57, 89]));
  });

  it('reduces local color error across a smooth gradient', () => {
    const width = 256, height = 8;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) rgba.set([x, 32 + y, 90, 255], (y * width + x) * 4);
    }
    const { palette, indexed } = indexGifFrame(rgba, width);

    function localError(indices: Uint8Array) {
      let error = 0;
      for (let y = 0; y < height; y += 4) {
        for (let x = 0; x < width; x += 4) {
          const sum = [0, 0, 0];
          for (let dy = 0; dy < 4; dy++) {
            for (let dx = 0; dx < 4; dx++) {
              const i = (y + dy) * width + x + dx;
              for (let c = 0; c < 3; c++) sum[c] += palette[indices[i]][c] - rgba[i * 4 + c];
            }
          }
          error += Math.abs(sum[0]) + Math.abs(sum[1]) + Math.abs(sum[2]);
        }
      }
      return error;
    }

    expect(localError(indexed)).toBeLessThan(localError(applyPalette(rgba, palette)));
  });

  it('produces a stable bounded palette when a frame has more than 256 colors', () => {
    const width = 257;
    const rgba = new Uint8ClampedArray(width * 4 * 4);
    for (let i = 0; i < rgba.length / 4; i++) {
      const x = i % width;
      rgba.set([x & 255, x >> 8, 130, 255], i * 4);
    }

    const frame = indexGifFrame(rgba, width);
    expect(frame.palette.length).toBeLessThanOrEqual(256);
    expect(frame.indexed).toHaveLength(width * 4);
    expect(frame.indexed.every(index => index < frame.palette.length)).toBe(true);
    expect(indexGifFrame(rgba, width)).toEqual(frame);
  });
});
