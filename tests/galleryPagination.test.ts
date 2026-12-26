import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { put } from '../src/shared/db';
import type { ImageRecord } from '../src/shared/types';
import { downloadBatch } from '../src/gallery/download';

vi.mock('../src/gallery/download', async importOriginal => ({
  ...await importOriginal<typeof import('../src/gallery/download')>(),
  downloadBatch: vi.fn().mockResolvedValue({ done: 31, failed: 0 })
}));

afterEach(() => vi.unstubAllGlobals());

it('pages both tabs independently and confirms only ready matches on the page or in a non-default folder', async () => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } } });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  document.body.innerHTML = '<div id="root"></div>';
  await put('roots', { id: 'disk', name: 'Media', handle: {} });
  await put('folders', { id: 'default', name: 'Media', rootId: 'disk', path: [], order: 0, isDefault: true });
  await put('folders', { id: 'cats', name: 'Cats', rootId: 'disk', path: ['Cats'], order: 1 });

  const videos = Array.from({ length: 241 }, (_, i): ImageRecord => ({
    mediaId: `video-${i}`, mediaType: 'video', format: 'mp4', author: 'artist', postId: '1', postUrl: '',
    originalUrl: '', previewUrl: '', collectedAt: 1000 - i, status: 'pending',
    folderId: i === 32 ? 'cats' : i === 31 ? 'default' : null
  }));
  await Promise.all(videos.map(item => put('images', item)));
  await put('images', { ...videos[0], mediaId: 'photo', collectedAt: 1, format: 'jpg', mediaType: 'image', folderId: 'cats' });
  await Promise.all(videos.slice(0, 35).map(item => put('history', {
    ...item, mediaId: 'saved-' + item.mediaId, downloadedAt: item.collectedAt, filename: item.mediaId + '.mp4', folderName: 'Media'
  })));
  await import('../src/gallery/gallery');

  const button = (label: string) => [...document.querySelectorAll('button')].find(el => el.textContent === label)!;
  const pager = (label: string) => document.querySelector<HTMLButtonElement>(`nav button[aria-label="${label}"]`)!;
  const checkPage = (page: number, count: number) => vi.waitFor(() => {
    expect(document.querySelector('nav [aria-current=page]')?.textContent).toBe(String(page));
    expect(document.querySelectorAll('.card, .history-card')).toHaveLength(count);
  });

  await checkPage(1, 30);
  expect(pager('First page').disabled).toBe(true);
  expect(document.querySelector('nav')?.textContent).toContain('…');
  pager('Last page').click();
  await checkPage(9, 2);
  button('Select page').click();
  pager('Previous page').click();
  await checkPage(8, 30);
  button('Select page').click();
  await vi.waitFor(() => expect(document.querySelector('.toolbar-right')?.textContent).toContain('32 selected'));

  button('History (35)').click();
  await checkPage(1, 30);
  pager('Next page').click();
  await checkPage(2, 5);
  button('Collection (242)').click();
  await checkPage(8, 30);
  button('History (35)').click();
  await checkPage(2, 5);
  button('Collection (242)').click();
  button('Videos').click();
  await checkPage(1, 30);

  button('Download').click();
  await vi.waitFor(() => expect(button('Download 31 videos')).toBeDefined());
  expect(document.querySelector('#confirm-message')?.textContent).toContain('30 on this page and 1 assigned');
  expect(document.querySelector('#confirm-message')?.textContent).toContain('default folder');
  button('Cancel').click();
  await vi.waitFor(() => expect(document.querySelector('[role=alertdialog]')).toBeNull());
  expect(downloadBatch).not.toHaveBeenCalled();
  button('Download').click();
  await vi.waitFor(() => expect(button('Download 31 videos')).toBeDefined());
  button('Download 31 videos').click();
  await vi.waitFor(() => expect(downloadBatch).toHaveBeenCalledTimes(1));
  expect(vi.mocked(downloadBatch).mock.calls[0][0].map(item => item.mediaId))
    .toEqual([...videos.slice(0, 30), videos[32]].map(item => item.mediaId));

  pager('Page 9').click();
  await checkPage(9, 1);
  document.querySelector<HTMLButtonElement>('.card-footer button')!.click();
  await vi.waitFor(() => expect(document.querySelector('.confirm-danger')).toBeTruthy());
  document.querySelector<HTMLButtonElement>('.confirm-danger')!.click();
  await checkPage(8, 30);
  expect(pager('Last page').disabled).toBe(true);
});
