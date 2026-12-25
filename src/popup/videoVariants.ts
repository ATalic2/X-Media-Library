const lookupEvent = 'x-media-library-video-lookup';
const resultEvent = 'x-media-library-video-result';

function posterKey(value: string) {
  const match = /^https:\/\/pbs\.twimg\.com\/(amplify_video|ext_tw_video)_thumb\/(\d+)\//.exec(value);
  return match ? `${match[1]}/${match[2]}` : null;
}

function variantKey(value: string) {
  const match = /^https:\/\/video\.twimg\.com\/(amplify_video|ext_tw_video)\/(\d+)\/(?:pu\/)?vid\/[^?#]+\.mp4(?:[?#]|$)/i.exec(value);
  return match ? `${match[1]}/${match[2]}` : null;
}

type Variant = { url: string; bitrate: number };
export type VariantCache = Map<string, Variant>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

export function rememberVideoVariants(payload: unknown, cache: VariantCache) {
  const pending = [payload];
  while (pending.length) {
    const node = pending.pop();
    if (!isRecord(node)) continue;

    // Timeline entries can also contain quoted posts and multiple attachments.
    const info = node.video_info;
    if (isRecord(info) && Array.isArray(info.variants)) {
      for (const variant of info.variants) {
        if (variant?.content_type !== 'video/mp4' || typeof variant.url !== 'string') continue;
        const key = variantKey(variant.url);
        if (!key) continue;

        const bitrate = typeof variant.bitrate === 'number' ? variant.bitrate : 0;
        if ((cache.get(key)?.bitrate ?? -1) > bitrate) continue;
        cache.delete(key);
        cache.set(key, { url: variant.url, bitrate });
        if (cache.size > 2048) cache.delete(cache.keys().next().value!);
      }
    }

    for (const child of Object.values(node)) {
      if (isRecord(child)) pending.push(child);
    }
  }
}

export function serveVideoVariants(cache: VariantCache) {
  window.addEventListener(lookupEvent, event => {
    const key = (event as CustomEvent<unknown>).detail;
    const variant = typeof key === 'string' && cache.get(key);
    if (variant) window.dispatchEvent(new CustomEvent(resultEvent, { detail: variant.url }));
  });
}

export function videoUrlFromTimeline(poster: string): string | null {
  const key = posterKey(poster);
  if (!key) return null;

  // Both content-script worlds share DOM events. Pass only the requested URL.
  let url: string | null = null;
  const receive = (event: Event) => {
    const value = (event as CustomEvent<unknown>).detail;
    if (typeof value === 'string' && variantKey(value) === key) url = value;
  };
  window.addEventListener(resultEvent, receive);
  try {
    window.dispatchEvent(new CustomEvent(lookupEvent, { detail: key }));
  } finally {
    window.removeEventListener(resultEvent, receive);
  }
  return url;
}
