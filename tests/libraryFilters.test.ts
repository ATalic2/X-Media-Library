import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { addImages, downloadedIds, put } from '../src/shared/db';
import type { HistoryRecord, ImageRecord } from '../src/shared/types';

const photo: ImageRecord = {
  mediaId: 'photo', author: 'art', format: 'jpeg', postId: '1', postUrl: '', previewUrl: '',
  originalUrl: '', status: 'pending', collectedAt: 1, folderId: null
};

afterEach(() => vi.unstubAllGlobals());

it('searches the collection and history by type, filename, author and folder across the full download history', async () => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } } });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  document.body.innerHTML = '<div id="root"></div>';
  await put('folders', { id: 'pets', name: 'Animals', rootId: 'pictures', path: ['Cats'], isDefault: true, order: 0 });
  await addImages([photo, { ...photo, mediaId: 'clip', mediaType: 'video', format: 'mp4', folderId: 'pets' }]);

  // Existing installations may still have a short window saved by an older build.
  localStorage.setItem('x-media-library-history-days', '30');
  const saved: HistoryRecord = { ...photo, mediaId: 'saved', mediaType: 'gif', filename: 'saved (1).gif',
    rootName: 'Archive', folderPath: ['Dogs'], folderName: 'Dogs', downloadedAt: new Date(2020, 0, 1).getTime() };
  await put('history', saved);
  await put('history', { ...saved, mediaId: 'recent', filename: 'recent.gif', downloadedAt: Date.now() });
  await put('history', { ...saved, mediaId: 'hidden', hidden: true });
  await import('../src/gallery/gallery');

  const button = (text: string) => [...document.querySelectorAll('button')].find(el => el.textContent === text)!;
  const countCards = (count: number) => vi.waitFor(() => expect(document.querySelectorAll('.card, .history-card')).toHaveLength(count));
  const search = async (value: string, count: number) => {
    const input = document.querySelector<HTMLInputElement>('input[type=search]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await countCards(count);
  };

  await countCards(2);
  button('Select page').click();
  button('Images').click();
  await countCards(1);
  await vi.waitFor(() => expect(document.querySelector('.toolbar-right')?.textContent).toContain('1 selected'));
  await search('ART_photo.JPG', 1);
  await search('nothing matches', 0);
  expect(button('Download').disabled).toBe(true);
  await search('cats', 1);
  button('Videos').click();
  await vi.waitFor(() => expect(document.querySelector('.card .media-type')?.textContent).toBe('Video'));
  await search('@ART', 1);
  button('GIFs').click();
  await countCards(0);

  button('History (2)').click();
  await countCards(2);
  await search('archive / dogs', 2);
  await search('saved (1)', 1);
  expect(await downloadedIds(['saved'])).toEqual(['saved']);
  expect((await addImages([{ ...photo, mediaId: 'saved' }])).duplicate).toBe(1);
  await search('', 2);
});
