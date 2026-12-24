import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertMp4ToGif } from '../src/gallery/gif';

const video = vi.hoisted(() => ({
  timestamps: [] as number[],
  end: 0,
  width: 2,
  height: 1,
  dispose: vi.fn(),
}));

vi.mock('mediabunny', () => ({
  MP4: {},
  BlobSource: class {},
  Input: class {
    dispose = video.dispose;
    async getPrimaryVideoTrack() {
      return {
        canDecode: async () => true,
        getDisplayWidth: async () => video.width,
        getDisplayHeight: async () => video.height,
        getFirstTimestamp: async () => video.timestamps[0] ?? 0,
        computeDuration: async () => video.end,
      };
    }
  },
  CanvasSink: class {
    async *canvases() {
      const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]);
      const canvas = { width: video.width, height: video.height, getContext: () => ({ getImageData: () => ({ data }) }) };
      for (const timestamp of video.timestamps) yield { canvas, timestamp };
    }
  },
}));

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['video']) }));
  video.dispose.mockClear();
  video.width = 2;
  video.height = 1;
});

afterEach(() => vi.unstubAllGlobals());

describe('MP4 to GIF conversion', () => {
  it.each([
    { name: '30 fps', timestamps: [0, 1 / 30, 2 / 30], end: 0.1, ticks: [3, 4, 3] },
    { name: 'uneven frame timing with a track offset', timestamps: [1, 1.04, 1.12], end: 1.14, ticks: [4, 8, 2] },
    { name: 'a 70-second animation', timestamps: [0, 35], end: 70, ticks: [3500, 3500] },
    { name: 'a hold longer than one GIF delay', timestamps: [0], end: 700, ticks: [65535, 4465] },
    { name: 'a single frame', timestamps: [0], end: 0.25, ticks: [25] },
  ])('writes every frame and its delay for $name', async ({ timestamps, end, ticks }) => {
    video.timestamps = timestamps;
    video.end = end;
    const progress = vi.fn();
    const result = await convertMp4ToGif('clip.mp4', new AbortController().signal, progress);

    const bytes = await new Promise<Uint8Array>(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.readAsArrayBuffer(result);
    });

    expect(result.type).toBe('image/gif');
    expect(String.fromCharCode(...bytes)).toContain('NETSCAPE2.0');
    const delays = [];
    for (let i = 0; i < bytes.length; i++) {
      // Graphic Control Extension followed by the delay in hundredths of a second.
      if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4) {
        delays.push(bytes[i + 4] + 256 * bytes[i + 5]);
      }
    }
    expect(delays).toEqual(ticks);
    expect(progress).toHaveBeenLastCalledWith(100);
    expect(video.dispose).toHaveBeenCalled();
  });

  it('rejects an animation that crosses the cumulative pixel budget', async () => {
    video.width = 10_000;
    video.height = 10_000;
    video.timestamps = [0, 1, 2, 3];
    video.end = 4;
    const progress = vi.fn();

    await expect(convertMp4ToGif('clip.mp4', new AbortController().signal, progress))
      .rejects.toThrow('300 million pixels');
    expect(progress.mock.calls.flat()).toEqual([25, 50, 75]);
    expect(video.dispose).toHaveBeenCalled();
  });

  it('releases the input when conversion is cancelled', async () => {
    video.timestamps = [0, 0.04, 0.08];
    video.end = 0.12;
    const controller = new AbortController();
    await expect(convertMp4ToGif('clip.mp4', controller.signal, () => controller.abort()))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(video.dispose).toHaveBeenCalled();
  });
});
