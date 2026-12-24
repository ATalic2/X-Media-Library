import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBatch, uniqueFilename } from '../src/gallery/download';
import { get, getGif, put, putGif } from '../src/shared/db';
import type { FolderRecord, HistoryRecord, ImageRecord, RootRecord } from '../src/shared/types';

afterEach(() => vi.unstubAllGlobals());

describe('safe collisions', () => {
  it('keeps existing names and chooses a numbered suffix', async () => {
    const existing = new Set(['artist_ABC.jpg', 'artist_ABC (1).jpg']);
    const directory = { getFileHandle: async (name: string) => { if (!existing.has(name)) throw new DOMException('Missing', 'NotFoundError'); return { name }; } } as unknown as FileSystemDirectoryHandle;

    expect(await uniqueFilename(directory, 'artist_ABC.jpg')).toBe('artist_ABC (2).jpg');
  });
});

describe('assigned destinations', () => {
  it('stops before downloading when an assigned folder was removed', async () => {
    const image: ImageRecord = { mediaId: 'missing-folder-test', format: 'jpg', postId: '1', postUrl: 'https://x.com/artist/status/1', author: 'artist', previewUrl: '', originalUrl: 'https://pbs.twimg.com/media/missing-folder-test?format=jpg&name=orig', collectedAt: 1, folderId: 'removed', status: 'pending' };
    const defaultFolder: FolderRecord = { id: 'default', name: 'Default', rootId: 'root', path: [], order: 0, isDefault: true };

    await expect(downloadBatch([image], [defaultFolder], [], new AbortController().signal, () => {}))
      .rejects.toThrow('Assigned folder is missing for missing-folder-test');
  });

  it('records the actual default folder and path in history', async () => {
    const image: ImageRecord = { mediaId: 'default-history-test', format: 'jpg', postId: '4', postUrl: 'https://x.com/artist/status/4', author: 'artist', previewUrl: '', originalUrl: 'https://pbs.twimg.com/media/default-history-test?format=jpg&name=orig', collectedAt: 1, folderId: null, status: 'pending' };
    const folder: FolderRecord = { id: 'destination', name: 'Art', rootId: 'root', path: ['Art'], order: 0, isDefault: true };
    const file = { createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }) };
    const destination = { getFileHandle: async (_name: string, options?: { create?: boolean }) => { if (!options?.create) throw new DOMException('Missing', 'NotFoundError'); return file; } } as unknown as FileSystemDirectoryHandle;
    const root: RootRecord = { id: 'root', name: 'Saved Pictures', handle: { queryPermission: async () => 'granted', getDirectoryHandle: async () => destination } as unknown as FileSystemDirectoryHandle };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['image'], { type: 'image/jpeg' }) }));
    await put('images', image);
    await downloadBatch([image], [folder], [root], new AbortController().signal, () => {});
    const saved = await get<HistoryRecord>('history', image.mediaId);

    expect(saved).toMatchObject({ folderId: 'destination', rootId: 'root', rootName: 'Saved Pictures', folderPath: ['Art'], folderName: 'Art' });
  });

  it('saves an MP4 video when the CDN returns video data', async () => {
    const video: ImageRecord = { mediaId: 'video-download-test', format: 'mp4', mediaType: 'video', postId: '5', postUrl: 'https://x.com/artist/status/5', author: 'artist', previewUrl: '', originalUrl: 'https://video.twimg.com/tweet_video/test.mp4', collectedAt: 1, folderId: null, status: 'pending' };
    const folder: FolderRecord = { id: 'video-destination', name: 'Videos', rootId: 'video-root', path: [], order: 0, isDefault: true };
    let savedName = '';
    const directory = { queryPermission: async () => 'granted', getFileHandle: async (name: string, options?: { create?: boolean }) => { if (!options?.create) throw new DOMException('Missing', 'NotFoundError'); savedName = name; return { createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }) }; } } as unknown as FileSystemDirectoryHandle;
    const root: RootRecord = { id: 'video-root', name: 'Videos', handle: directory };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['video'], { type: 'video/mp4' }) }));
    await put('images', video);
    const progress = await downloadBatch([video], [folder], [root], new AbortController().signal, () => {});

    expect(progress.done).toBe(1);
    expect(savedName).toBe('artist_video-download-test.mp4');
  });

  it('writes a converted GIF from persistent cache without fetching the MP4 again', async () => {
    const gif: ImageRecord = { mediaId: 'converted-gif-test', format: 'mp4', mediaType: 'gif', postId: '6', postUrl: 'https://x.com/artist/status/6', author: 'artist', previewUrl: '', originalUrl: 'https://video.twimg.com/tweet_video/test.mp4', collectedAt: 1, folderId: null, status: 'pending' };
    const folder: FolderRecord = { id: 'gif-destination', name: 'GIFs', rootId: 'gif-root', path: [], order: 0, isDefault: true };
    const converted = new Blob(['GIF89a'], { type: 'image/gif' });
    Object.defineProperty(converted, 'arrayBuffer', { value: async () => new TextEncoder().encode('GIF89a').buffer });
    let savedName = '';
    let written: Blob | undefined;
    const directory = { queryPermission: async () => 'granted', getFileHandle: async (name: string, options?: { create?: boolean }) => { if (!options?.create) throw new DOMException('Missing', 'NotFoundError'); savedName = name; return { createWritable: async () => ({ write: async (blob: Blob) => { written = blob; }, close: async () => {}, abort: async () => {} }) }; } } as unknown as FileSystemDirectoryHandle;
    vi.stubGlobal('fetch', vi.fn());
    await put('images', gif);
    await putGif(gif.mediaId, converted);

    expect((await getGif(gif.mediaId))?.type).toBe('image/gif');
    const result = await downloadBatch([gif], [folder], [{ id: 'gif-root', name: 'GIFs', handle: directory }], new AbortController().signal, () => {});

    expect(result.done).toBe(1);
    expect(savedName).toBe('artist_converted-gif-test.gif');
    expect(written?.type).toBe('image/gif');
    expect(fetch).not.toHaveBeenCalled();
    expect((await get<HistoryRecord>('history', gif.mediaId))?.filename).toBe(savedName);
    expect(await getGif(gif.mediaId)).toBeUndefined();
  });
});
