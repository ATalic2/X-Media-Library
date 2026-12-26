import type { ImageRecord } from './types';

const mediaPath = /^\/media\/([A-Za-z0-9_-]+)(?:\.([a-z0-9]+))?$/i;
const formats = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);

export function parseMediaUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.hostname !== 'pbs.twimg.com') return null;

  const match = mediaPath.exec(url.pathname);
  const format = (url.searchParams.get('format') || match?.[2] || '').toLowerCase();
  if (!match || !formats.has(format)) return null;

  const canonical = (name: string) => `https://pbs.twimg.com/media/${match[1]}?format=${format}&name=${name}`;
  return { mediaId: match[1], format, previewUrl: canonical('small'), largeUrl: canonical('large'), originalUrl: canonical('orig') };
}

export function parseVideoUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.hostname !== 'video.twimg.com' || !url.pathname.toLowerCase().endsWith('.mp4')) return null;
  return url.href;
}

export function clipMediaId(postId: string, directUrl: string) {
  const path = new URL(directUrl).pathname;
  // Renditions of these assets share the same CDN directory.
  const video = /^\/(ext_tw_video|amplify_video)\/(\d+)\//.exec(path);
  const gif = /^\/tweet_video\/([A-Za-z0-9_-]+)\.mp4$/i.exec(path);
  const asset = video ? `${video[1]}_${video[2]}` : gif ? `tweet_video_${gif[1]}` : path;
  return `${postId}:clip:${asset}`;
}

export function mediaTypeOf(item: Pick<ImageRecord, 'mediaType' | 'format'>) {
  if (item.mediaType) return item.mediaType;
  if (item.format === 'gif') return 'gif';
  return item.format === 'mp4' ? 'video' : 'image';
}

export function filenameFor(image: Pick<ImageRecord, 'author' | 'mediaId' | 'format' | 'mediaType'>) {
  const author = image.author.replace(/[^A-Za-z0-9_]/g, '').slice(0, 30) || 'unknown';
  const fileId = image.mediaId.includes(':clip:') ? image.mediaId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 160) : image.mediaId;
  const format = image.mediaType === 'gif' ? 'gif' : image.format;
  return `${author}_${fileId}.${format === 'jpeg' ? 'jpg' : format}`;
}
