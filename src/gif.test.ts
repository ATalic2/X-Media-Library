import { afterEach, describe, expect, it, vi } from 'vitest';
import { convertMp4ToGif } from './gif';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('MP4 to GIF conversion', () => {
  it('encodes decoded frames as a looping GIF', async () => {
    class FakeVideo extends EventTarget {
      duration = 0.2;
      videoWidth = 2;
      videoHeight = 2;
      preload = '';
      muted = false;
      playsInline = false;
      set src(_value: string) { setTimeout(() => this.dispatchEvent(new Event('loadedmetadata')), 0); }
      set currentTime(_value: number) { setTimeout(() => this.dispatchEvent(new Event('seeked')), 0); }
      removeAttribute() {}
      load() {}
    }
    const video = new FakeVideo();
    const context = { drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255, 255, 0, 0, 255, 0, 0, 255, 255]) }) };
    const canvas = { width: 0, height: 0, getContext: () => context };
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((name: string) => name === 'video' ? video : name === 'canvas' ? canvas : createElement(name)) as typeof document.createElement);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['video'], { type: 'video/mp4' }) }));
    const previousCreate = URL.createObjectURL;
    const previousRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn().mockReturnValue('blob:test');
    URL.revokeObjectURL = vi.fn();
    try {
      const percentages: number[] = [];
      const result = await convertMp4ToGif('https://video.twimg.com/tweet_video/example.mp4', new AbortController().signal, value => percentages.push(value));
      expect(result.type).toBe('image/gif');
      expect(result.size).toBeGreaterThan(40);
      expect(percentages.at(-1)).toBe(100);
      const bytes = await new Promise<Uint8Array>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer)); reader.readAsArrayBuffer(result); });
      expect(String.fromCharCode(...bytes.slice(0, 6))).toBe('GIF89a');
    } finally {
      URL.createObjectURL = previousCreate;
      URL.revokeObjectURL = previousRevoke;
    }
  });
});
