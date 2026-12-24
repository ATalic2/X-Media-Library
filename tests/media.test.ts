import { describe, expect, it } from 'vitest';
import { collectVisiblePosts, collectVisiblePostsUntil, extractPost } from '../src/popup/scanPosts';
import { filenameFor, parseMediaUrl, parseVideoUrl } from '../src/shared/media';

describe('X media extraction', () => {
  it('accepts only direct media URLs and strips extra parameters', () => {
    expect(parseMediaUrl('https://pbs.twimg.com/media/HYXzYtibIAA41nt?format=jpg&name=900x900&utm_source=test')?.originalUrl).toBe('https://pbs.twimg.com/media/HYXzYtibIAA41nt?format=jpg&name=orig');
    expect(parseMediaUrl('https://evil.example/media/a?format=jpg&name=small')).toBeNull();
  });

  it('collects every unique image from a rendered post', () => {
    const article = document.createElement('article');
    article.innerHTML = `<a href="/pon_de_c2/status/2127374819113279531">Dec 9</a>${['HYXzYtibIAA41nt','HYXzZ9caoAA1XYh','HYXzbXzacAABUK0','HYXzcWya0AA68yU','HYXzdkfaUAA0oLB','HYXzetUaoAEUJ3-','HYXzfu7a4AACU0J'].map(id => `<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/${id}?format=jpg&name=small"></div>`).join('')}`;
    const images = extractPost(article);

    expect(images).toHaveLength(7);
    expect(images[6].postUrl).toBe('https://x.com/pon_de_c2/status/2127374819113279531');
    expect(new Set(images.map(item => item.mediaId)).size).toBe(7);
  });

  it('collects a GIF from its poster and a direct MP4 video', () => {
    const article = document.createElement('article');
    article.innerHTML = '<a href="/artist/status/123">date</a><video poster="https://pbs.twimg.com/tweet_video_thumb/Gif123.jpg" loop></video><video src="https://video.twimg.com/ext_tw_video/456/pu/vid/720x1280/clip.mp4?tag=12" poster="https://pbs.twimg.com/ext_tw_video_thumb/456/pu/img/frame.jpg" loop></video>';

    expect(extractPost(article)).toMatchObject([
      { mediaId: '123:clip:tweet_video_Gif123', mediaType: 'gif', format: 'mp4', originalUrl: 'https://video.twimg.com/tweet_video/Gif123.mp4' },
      { mediaId: '123:clip:ext_tw_video_456', mediaType: 'video', format: 'mp4', originalUrl: 'https://video.twimg.com/ext_tw_video/456/pu/vid/720x1280/clip.mp4?tag=12' }
    ]);

    expect(parseVideoUrl('blob:https://x.com/123')).toBeNull();
    expect(parseVideoUrl('https://evil.example/clip.mp4')).toBeNull();
  });

  it('recognizes the same clip when another clip becomes playable and the rendition changes', () => {
    const article = document.createElement('article');
    article.innerHTML = '<a href="/artist/status/123">date</a><video></video><video src="https://video.twimg.com/amplify_video/222/vid/720x480/clip.mp4?tag=1"></video>';
    const [saved] = extractPost(article);
    const [first, second] = article.querySelectorAll('video');
    first.src = 'https://video.twimg.com/other/unique.mp4';
    second.src = 'https://video.twimg.com/amplify_video/222/vid/360x240/alternate.mp4?tag=2';

    expect(extractPost(article)[1].mediaId).toBe(saved.mediaId);
    article.prepend(second);
    const scan = collectVisiblePostsUntil([article], new Set(), new Map(), Infinity, new Set([saved.mediaId]));

    expect(scan.stoppedAt).toBe(saved.mediaId);
    expect(scan.newImages.map(item => item.originalUrl)).toEqual([first.src]);
    expect(filenameFor(scan.newImages[0])).not.toMatch(/[<>:"/\\|?*]/);
  });

  it('makes a stable safe filename', () => { expect(filenameFor({ author: 'artist_name', mediaId: 'AbC-123', format: 'jpg' })).toBe('artist_name_AbC-123.jpg'); });
  it('retains media across virtualized pages and picks up late images', () => {
    const post = (id: string, mediaId?: string) => { const article = document.createElement('article'); article.innerHTML = `<a href="/artist/status/${id}">time</a>${mediaId ? `<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/${mediaId}?format=jpg&name=small"></div>` : ''}`; return article; };
    const seen = new Set<string>(); const found = new Map();
    const first = [post('101', 'HZQFcNBaoAAck3n'), post('102')];

    expect(collectVisiblePosts(first, seen, found)).toHaveLength(1);
    first[1] = post('102', 'HZQTHCGaUAAbtSm');

    expect(collectVisiblePosts(first, seen, found)).toHaveLength(1);
    expect(collectVisiblePosts([post('201', 'HYmmpLibcAA2eY-'), post('202', 'HYjE9FyXQAA5xhk')], seen, found)).toHaveLength(2);
    expect([...found.keys()]).toEqual(['HZQFcNBaoAAck3n', 'HZQTHCGaUAAbtSm', 'HYmmpLibcAA2eY-', 'HYjE9FyXQAA5xhk']);
  });

  it('collects the remaining images in the first post with a previous download', () => {
    const article = (id: string, ...mediaIds: string[]) => {
      const node = document.createElement('article');
      node.innerHTML = `<a href="/artist/status/${id}">time</a>` + mediaIds.map(mediaId =>
        `<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/${mediaId}?format=jpg&name=small"></div>`
      ).join('');
      return node;
    };
    const seen = new Set<string>(); const found = new Map();
    const result = collectVisiblePostsUntil([article('1', 'NewA'), article('2', 'OldB', 'NewC', 'OldD'), article('3', 'NewE')], seen, found, Infinity, new Set(['OldB', 'OldD']));

    expect(result.newImages.map(image => image.mediaId)).toEqual(['NewA', 'NewC']);
    expect(result.stoppedAt).toBe('OldB');
    expect([...found.keys()]).toEqual(['NewA', 'NewC']);
    expect([...seen]).toEqual(['1', '2']);
  });
});
