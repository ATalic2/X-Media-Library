import { GIFEncoder, applyPalette, quantize } from 'gifenc';

function waitForVideo(video: HTMLVideoElement, event: 'loadedmetadata' | 'seeked', signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error(`Timed out waiting for ${event}`)), 20000);
    const done = () => finish();
    const fail = () => finish(new Error('Could not decode the MP4'));
    const abort = () => finish(signal.reason || new DOMException('Cancelled', 'AbortError'));
    function finish(error?: unknown) {
      clearTimeout(timeout);
      video.removeEventListener(event, done);
      video.removeEventListener('error', fail);
      signal.removeEventListener('abort', abort);
      error ? reject(error) : resolve();
    }
    video.addEventListener(event, done, { once: true });
    video.addEventListener('error', fail, { once: true });
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}

export async function convertMp4ToGif(sourceUrl: string, signal: AbortSignal, onProgress: (progress: number) => void): Promise<Blob> {
  const response = await fetch(sourceUrl, { signal });
  if (!response.ok) throw new Error(`Could not fetch GIF source: HTTP ${response.status}`);
  const source = await response.blob();
  if (!source.size) throw new Error('GIF source is empty');
  const sourceObjectUrl = URL.createObjectURL(source);
  const video = document.createElement('video');
  video.preload = 'auto'; video.muted = true; video.playsInline = true;
  try {
    const metadata = waitForVideo(video, 'loadedmetadata', signal);
    video.src = sourceObjectUrl;
    await metadata;
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not read GIF duration');
    if (duration > 60) throw new Error('GIF is longer than 60 seconds');
    if (!video.videoWidth || !video.videoHeight) throw new Error('Could not read GIF dimensions');
    const width = Math.max(1, Math.round(video.videoWidth * Math.min(1, 480 / video.videoWidth)));
    const height = Math.max(1, Math.round(video.videoHeight * width / video.videoWidth));
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas is unavailable');
    const fps = 10;
    const frameCount = Math.max(1, Math.ceil(duration * fps));
    const delay = Math.max(20, Math.round(duration * 1000 / frameCount / 10) * 10);
    const gif = GIFEncoder();
    for (let frame = 0; frame < frameCount; frame++) {
      if (signal.aborted) throw signal.reason || new DOMException('Cancelled', 'AbortError');
      const seek = waitForVideo(video, 'seeked', signal);
      video.currentTime = Math.min(duration - 0.001, (frame + 0.5) * duration / frameCount);
      await seek;
      context.drawImage(video, 0, 0, width, height);
      const rgba = context.getImageData(0, 0, width, height).data;
      const palette = quantize(rgba, 256);
      gif.writeFrame(applyPalette(rgba, palette), width, height, { palette, delay, repeat: 0 });
      onProgress(Math.round((frame + 1) / frameCount * 100));
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    gif.finish();
    return new Blob([new Uint8Array(gif.bytes())], { type: 'image/gif' });
  } finally {
    video.removeAttribute('src'); video.load(); URL.revokeObjectURL(sourceObjectUrl);
  }
}
