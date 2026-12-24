import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { addImages, downloadedIds, folders, get, hasGif, moveImageToHistory, pruneGifCache, put, remove, removeImagesFromCollection, saveFolder, setDefaultFolder } from '../src/shared/db';
import type { FolderRecord, HistoryRecord, ImageRecord } from '../src/shared/types';

describe('default folder selection', () => {
  it('keeps one default across concurrent choices and stale folder edits', async () => {
    const first: FolderRecord = { id: 'first', name: 'Art', rootId: 'a', path: [], order: 0 };
    const second: FolderRecord = { id: 'second', name: 'Photos', rootId: 'b', path: [], order: 1 };
    const defaultIds = async () => (await folders()).filter(folder => folder.isDefault).map(folder => folder.id);
    await Promise.all([saveFolder(first), saveFolder(second)]);

    expect(await defaultIds()).toEqual([first.id]);
    await Promise.all([setDefaultFolder(first.id), setDefaultFolder(second.id)]);

    expect(await defaultIds()).toEqual([second.id]);
    await saveFolder({ ...first, isDefault: true, color: '#abcdef' });
    await saveFolder({ ...second, available: true });

    expect(await defaultIds()).toEqual([second.id]);
    expect(await get('folders', first.id)).toMatchObject({ color: '#abcdef' });
    await expect(setDefaultFolder('removed')).rejects.toThrow('no longer available');
    expect(await defaultIds()).toEqual([second.id]);
  });
});

describe('persistent duplicate tracking', () => {
  it('matches legacy pending and saved clips by URL across rescans of the same post', async () => {
    const saved: ImageRecord = {
      mediaId: '789_video_0', postId: '789', mediaType: 'video', format: 'mp4',
      originalUrl: 'https://video.twimg.com/ext_tw_video/111/vid/720x480/old.mp4',
      postUrl: 'https://x.com/artist/status/789', author: 'artist', previewUrl: '',
      collectedAt: 1, folderId: 'art', status: 'pending'
    };
    const pending: ImageRecord = { ...saved, mediaId: '789_video_1', mediaType: 'gif', originalUrl: 'https://video.twimg.com/tweet_video/abc.mp4' };
    const history: HistoryRecord = { ...saved, filename: 'artist_789_video_0.mp4', downloadedAt: 2, folderName: 'Art' };
    await put('history', history);
    await put('images', pending);
    const rescan = [
      { ...pending, mediaId: '789:clip:tweet_video_abc' },
      { ...saved, mediaId: '789:clip:ext_tw_video_111', originalUrl: 'https://video.twimg.com/ext_tw_video/111/vid/360x240/new.mp4' },
      { ...saved, mediaId: '789:clip:ext_tw_video_222', originalUrl: 'https://video.twimg.com/ext_tw_video/222/vid/clip.mp4' }
    ];

    expect(await addImages(rescan)).toEqual({ added: 1, duplicate: 2 });
    expect(await downloadedIds(rescan.map(item => item.mediaId))).toEqual([rescan[1].mediaId]);
    expect(await get('images', pending.mediaId)).toEqual(pending);
    expect(await get('history', saved.mediaId)).toEqual(history);
    expect(await get('images', rescan[2].mediaId)).toEqual(rescan[2]);
  });

  it('rejects a media ID already recorded in download history', async () => {
    const image: ImageRecord = { mediaId: 'HZQFcNBaoAAck3n', format: 'jpg', postId: '2131334829849690301', postUrl: 'https://x.com/artist/status/2131334829849690301', author: 'artist', previewUrl: 'https://pbs.twimg.com/media/HZQFcNBaoAAck3n?format=jpg&name=small', originalUrl: 'https://pbs.twimg.com/media/HZQFcNBaoAAck3n?format=jpg&name=orig', collectedAt: Date.now(), folderId: null, status: 'pending' };

    expect(await addImages([image])).toEqual({ added: 1, duplicate: 0 });
    expect(await addImages([image])).toEqual({ added: 0, duplicate: 1 });
    await put<HistoryRecord>('history', { ...image, downloadedAt: Date.now(), filename: 'artist_HZQFcNBaoAAck3n.jpg', folderName: 'Artwork' });
    await remove('images', image.mediaId);

    expect(await addImages([image])).toEqual({ added: 0, duplicate: 1 });
    expect(await downloadedIds(['unknown', image.mediaId])).toEqual([image.mediaId]);
    expect((await get<HistoryRecord>('history', image.mediaId))?.postUrl).toBe(image.postUrl);
    await put<HistoryRecord>('history', { ...image, downloadedAt: Date.now(), filename: 'artist_HZQFcNBaoAAck3n.jpg', folderName: 'Artwork', hidden: true });

    expect(await downloadedIds([image.mediaId])).toEqual([image.mediaId]);
    expect(await addImages([image])).toEqual({ added: 0, duplicate: 1 });
  });
});

describe('download history move', () => {
  it('commits history and collection removal together', async () => {
    const image: ImageRecord = { mediaId: 'atomic-move-test', format: 'jpg', postId: '2', postUrl: 'https://x.com/artist/status/2', author: 'artist', previewUrl: '', originalUrl: 'https://pbs.twimg.com/media/atomic-move-test?format=jpg&name=orig', collectedAt: 1, folderId: null, status: 'pending' };
    await put('images', image);
    await moveImageToHistory({ ...image, downloadedAt: 2, filename: 'artist_atomic-move-test.jpg', folderName: 'Artwork' });

    expect(await get('images', image.mediaId)).toBeUndefined();
    expect((await get<HistoryRecord>('history', image.mediaId))?.filename).toBe('artist_atomic-move-test.jpg');
  });

  it('keeps the collection entry if history cannot be written', async () => {
    const image: ImageRecord = { mediaId: 'failed-move-test', format: 'jpg', postId: '3', postUrl: 'https://x.com/artist/status/3', author: 'artist', previewUrl: '', originalUrl: 'https://pbs.twimg.com/media/failed-move-test?format=jpg&name=orig', collectedAt: 1, folderId: null, status: 'pending' };
    await put('images', image);
    const invalidHistory = { ...image, mediaId: undefined, downloadedAt: 2, filename: 'artist_failed-move-test.jpg', folderName: 'Artwork' } as unknown as HistoryRecord;

    await expect(moveImageToHistory(invalidHistory)).rejects.toThrow();
    expect(await get<ImageRecord>('images', image.mediaId)).toEqual(image);
  });
});

describe('batch collection removal', () => {
  it('removes only selected images', async () => {
    const base: ImageRecord = { mediaId: 'batch-one', format: 'jpg', postId: '5', postUrl: 'https://x.com/artist/status/5', author: 'artist', previewUrl: '', originalUrl: 'https://pbs.twimg.com/media/batch-one?format=jpg&name=orig', collectedAt: 1, folderId: null, status: 'pending' };
    await put('images', base);
    await put('images', { ...base, mediaId: 'batch-two' });
    await put('images', { ...base, mediaId: 'keep-this' });
    await removeImagesFromCollection(['batch-one', 'batch-two']);

    expect(await get('images', 'batch-one')).toBeUndefined();
    expect(await get('images', 'batch-two')).toBeUndefined();
    expect(await get<ImageRecord>('images', 'keep-this')).toMatchObject({ mediaId: 'keep-this' });
  });
});

describe('GIF cache cleanup', () => {
  it('removes old GIF bytes while keeping pending conversions', async () => {
    const pending: ImageRecord = { mediaId: 'pending-gif-cache', mediaType: 'gif', format: 'mp4', postId: '9', postUrl: 'https://x.com/artist/status/9', author: 'artist', previewUrl: '', originalUrl: 'https://video.twimg.com/tweet_video/pending.mp4', collectedAt: 1, folderId: null, status: 'pending' };
    await put('images', pending);
    await put('gifs', { mediaId: pending.mediaId, bytes: new ArrayBuffer(4) });
    await put('gifs', { mediaId: 'old-saved-gif-cache', bytes: new ArrayBuffer(4) });

    expect(await pruneGifCache()).toBe(1);
    expect(await hasGif(pending.mediaId)).toBe(true);
    expect(await hasGif('old-saved-gif-cache')).toBe(false);
  });
});
