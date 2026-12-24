import { GIFEncoder } from 'gifenc';
import { indexGifFrame } from './gifPalette';
import { BlobSource, CanvasSink, Input, MP4, type WrappedCanvas } from 'mediabunny';

const MAX_TOTAL_PIXELS = 300_000_000;
const MAX_FRAME_DELAY_TICKS = 65_535; // The GIF delay field is an unsigned 16-bit value.

export async function convertMp4ToGif(sourceUrl: string, signal: AbortSignal, onProgress: (progress: number) => void): Promise<Blob> {
  const response = await fetch(sourceUrl, { signal });
  if (!response.ok) throw new Error(`Could not fetch GIF source: HTTP ${response.status}`);
  const source = await response.blob();
  if (!source.size) throw new Error('GIF source is empty');
  signal.throwIfAborted();

  const input = new Input({ formats: [MP4], source: new BlobSource(source) });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });

  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('Could not decode the MP4 video track');

    const start = Math.max(0, await track.getFirstTimestamp());
    const end = await track.computeDuration();
    const duration = end - start;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not read GIF duration');

    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    if (!width || !height) throw new Error('Could not read GIF dimensions');

    let remainingPixels = MAX_TOTAL_PIXELS;
    const budgetError = 'GIF exceeds the conversion limit of 300 million pixels across all frames.';
    if (width * height > remainingPixels) throw new Error(budgetError);
    const sink = new CanvasSink(track, { width, poolSize: 2 });
    const gif = GIFEncoder();
    let writtenTicks = 0;

    function writeFrame({ canvas }: WrappedCanvas, until: number) {
      // Round the end time on the source timeline so fractional delays don't accumulate.
      const endTicks = Math.max(writtenTicks + 1, Math.round((until - start) * 100));
      let ticks = endTicks - writtenTicks;
      const { width, height } = canvas;
      // A hold longer than one GIF delay field needs multiple identical frames.
      const pixels = width * height * Math.ceil(ticks / MAX_FRAME_DELAY_TICKS);
      if (pixels > remainingPixels) throw new Error(budgetError);
      remainingPixels -= pixels;

      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is unavailable');
      const rgba = context.getImageData(0, 0, width, height).data;
      const { palette, indexed } = indexGifFrame(rgba, width);
      while (ticks > 0) {
        const frameTicks = Math.min(ticks, MAX_FRAME_DELAY_TICKS);
        gif.writeFrame(indexed, width, height, { palette, delay: frameTicks * 10, repeat: 0 });
        ticks -= frameTicks;
      }
      writtenTicks = endTicks;
    }

    // The next presentation timestamp tells us how long the previous image stays visible.
    let previous: WrappedCanvas | undefined;
    for await (const frame of sink.canvases(start)) {
      signal.throwIfAborted();
      if (previous) {
        writeFrame(previous, frame.timestamp);
        onProgress(Math.min(99, Math.round((frame.timestamp - start) / duration * 100)));
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      previous = frame;
    }

    signal.throwIfAborted();
    if (!previous) throw new Error('The MP4 has no video frames');
    writeFrame(previous, end);
    gif.finish();
    onProgress(100);
    return new Blob([new Uint8Array(gif.bytes())], { type: 'image/gif' });
  } finally {
    signal.removeEventListener('abort', dispose);
    input.dispose();
  }
}
