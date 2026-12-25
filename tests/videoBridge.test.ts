import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectVisiblePostsUntil } from '../src/popup/scanPosts';
import { rememberVideoVariants, type VariantCache } from '../src/popup/videoVariants';

const file = (id: string, name: string) => `https://video.twimg.com/amplify_video/${id}/vid/avc1/${name}.mp4?tag=29`;
const media = (id: string) => ({
  video_info: { variants: [
    { content_type: 'application/x-mpegURL', url: `https://video.twimg.com/amplify_video/${id}/pl/main.m3u8` },
    { content_type: 'video/mp4', bitrate: 2176000, url: file(id, '720x1280/best') },
    { content_type: 'video/mp4', bitrate: 632000, url: file(id, '320x568/small') }
  ] }
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('timeline MP4 fallback', () => {
  it('ignores streaming, audio and external URLs', () => {
    const cache: VariantCache = new Map();
    const variants = [
      { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/amplify_video/1/pl/a.m3u8' },
      { content_type: 'video/mp4', url: 'https://video.twimg.com/amplify_video/1/aud/mp4a/a.mp4' },
      { content_type: 'video/mp4', url: file('1', 'clip').replace('video.twimg.com', 'example.org') }
    ];
    rememberVideoVariants({ video_info: { variants } }, cache);
    expect(cache.size).toBe(0);
  });

  it('resolves blob players through Likes fetch and Bookmarks XHR while respecting scan deduplication', async () => {
    const response = new Response(JSON.stringify({ data: { extended_entities: { media: [media('111')] } } }));
    Object.defineProperty(response, 'url', { value: 'https://x.com/i/api/graphql/query/Likes?variables=example' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => {});
    await import('../src/popup/videoBridge');

    const article = document.createElement('article');
    article.innerHTML = '<a href="/artist/status/123">post</a>' + ['222', '111', '333'].map(id =>
      `<video src="blob:https://x.com/local" poster="https://pbs.twimg.com/amplify_video_thumb/${id}/img/frame.jpg"></video>`
    ).join('');
    const scan = (downloaded = new Set<string>()) =>
      collectVisiblePostsUntil([article], new Set(), new Map(), 1, downloaded);

    const original = await window.fetch(response.url);
    expect(await original.json()).toHaveProperty('data');
    await vi.waitFor(() => expect(scan().newImages.map(item => item.originalUrl)).toEqual([file('111', '720x1280/best')]));

    const xhr = new XMLHttpRequest();
    let operation = 'HomeTimeline';
    Object.defineProperties(xhr, {
      responseURL: { get: () => `https://x.com/i/api/graphql/query/${operation}` },
      status: { value: 200 },
      responseText: { value: JSON.stringify({ media: [media('222')] }) }
    });
    xhr.send();
    xhr.dispatchEvent(new Event('loadend'));
    expect(scan().newImages).toHaveLength(1);
    operation = 'Bookmarks';
    xhr.send();
    xhr.dispatchEvent(new Event('loadend'));

    const items = scan().newImages;
    expect(items.map(item => item.originalUrl)).toEqual([file('222', '720x1280/best'), file('111', '720x1280/best')]);
    expect(items[0]).toMatchObject({ mediaId: '123:clip:amplify_video_222', mediaType: 'video' });
    const repeat = scan(new Set([items[0].mediaId]));
    expect(repeat.stoppedAt).toBe(items[0].mediaId);
    expect(repeat.newImages).toEqual([expect.objectContaining({ mediaId: items[1].mediaId })]);
  });
});
