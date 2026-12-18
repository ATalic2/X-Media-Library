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
function gifUrlFromPoster(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.hostname !== 'pbs.twimg.com') return null;
  const match = /^\/tweet_video_thumb\/([A-Za-z0-9_-]+)\.(?:jpg|png|webp)$/i.exec(url.pathname);
  return match ? `https://video.twimg.com/tweet_video/${match[1]}.mp4` : null;
}
export function extractPost(article: Element): ImageRecord[] {
  const links = [...article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')];
  const postLink = links.find(link => { const path = new URL(link.getAttribute('href') || link.href, 'https://x.com').pathname; return /^\/[^/]+\/status\/\d+(?:\/|$)/.test(path) && !/\/photo\//.test(path); });
  if (!postLink) return [];
  const postUrl = new URL(postLink.getAttribute('href') || postLink.href, 'https://x.com');
  const match = /^\/([^/]+)\/status\/(\d+)/.exec(postUrl.pathname);
  if (!match) return [];
  const seen = new Set<string>();
  const result: ImageRecord[] = [];
  for (const img of article.querySelectorAll<HTMLImageElement>('[data-testid="tweetPhoto"] img')) {
    const media = parseMediaUrl(img.currentSrc || img.src);
    if (!media || seen.has(media.mediaId)) continue;
    seen.add(media.mediaId);
    result.push({ ...media, postId: match[2], postUrl: `https://x.com/${match[1]}/status/${match[2]}`, author: match[1], collectedAt: Date.now(), folderId: null, status: 'pending' });
  }
  for (const video of article.querySelectorAll<HTMLVideoElement>('video')) {
    const poster = video.poster;
    const directUrl = parseVideoUrl(video.currentSrc) || parseVideoUrl(video.src) || parseVideoUrl(video.querySelector('source[src]')?.getAttribute('src') || '') || gifUrlFromPoster(poster);
    if (!directUrl) continue;
    const mediaId = clipMediaId(match[2], directUrl);
    if (seen.has(mediaId)) continue;
    seen.add(mediaId);
    const mediaType = /\/tweet_video(?:_thumb)?\//.test(directUrl + poster) ? 'gif' : 'video';
    result.push({ mediaId, format: 'mp4', mediaType, previewUrl: poster.startsWith('https://pbs.twimg.com/') ? poster : '', originalUrl: directUrl, postId: match[2], postUrl: `https://x.com/${match[1]}/status/${match[2]}`, author: match[1], collectedAt: Date.now(), folderId: null, status: 'pending' });
  }
  return result;
}
export function collectVisiblePosts(articles: Iterable<Element>, seenPosts: Set<string>, found: Map<string, ImageRecord>, limit = Infinity) {
  return collectVisiblePostsUntil(articles, seenPosts, found, limit, new Set()).newImages;
}
export function collectVisiblePostsUntil(articles: Iterable<Element>, seenPosts: Set<string>, found: Map<string, ImageRecord>, limit: number, downloaded: Set<string>) {
  const newlyFound: ImageRecord[] = [];
  for (const article of articles) {
    const href = article.querySelector<HTMLAnchorElement>('a[href*="/status/"]')?.getAttribute('href') || '';
    const postId = /\/status\/(\d+)/.exec(href)?.[1];
    if (!postId) continue;
    if (!seenPosts.has(postId) && seenPosts.size >= limit) break;
    seenPosts.add(postId);
    let stoppedAt: string | null = null;
    for (const image of extractPost(article)) {
      if (downloaded.has(image.mediaId)) {
        stoppedAt ??= image.mediaId;
        continue;
      }
      if (found.has(image.mediaId)) continue;
      found.set(image.mediaId, image);
      newlyFound.push(image);
    }
    if (stoppedAt !== null) return { newImages: newlyFound, stoppedAt };
  }
  return { newImages: newlyFound, stoppedAt: null };
}
export function filenameFor(image: Pick<ImageRecord, 'author' | 'mediaId' | 'format'>) {
  const author = image.author.replace(/[^A-Za-z0-9_]/g, '').slice(0, 30) || 'unknown';
  const fileId = image.mediaId.includes(':clip:') ? image.mediaId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 160) : image.mediaId;
  return `${author}_${fileId}.${image.format === 'jpeg' ? 'jpg' : image.format}`;
}
