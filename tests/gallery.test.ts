import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { addImages, put, saveFolder } from '../src/shared/db';
import { downloadBatch } from '../src/gallery/download';
import type { ImageRecord } from '../src/shared/types';

vi.mock('../src/gallery/gif', () => ({ convertMp4ToGif: vi.fn().mockRejectedValue(new Error('Conversion failed')) }));
vi.mock('../src/gallery/download', async importOriginal => ({
  ...await importOriginal<typeof import('../src/gallery/download')>(),
  downloadBatch: vi.fn().mockResolvedValue({ done: 1, failed: 0 })
}));

afterEach(() => vi.unstubAllGlobals());

it('prompts for a folder before downloading ready items and leaves a failed GIF available for retry', async () => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } } });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  document.body.innerHTML = '<div id="root"></div>';
  const photo: ImageRecord = {
    mediaId: 'photo', format: 'jpg', postId: '1', postUrl: 'https://x.com/artist/status/1',
    author: 'artist', previewUrl: '', originalUrl: '', collectedAt: 1, folderId: null, status: 'pending'
  };
  await addImages([photo, { ...photo, mediaId: 'gif', format: 'mp4', mediaType: 'gif' }]);
  await import('../src/gallery/gallery');
  const button = (label: string) => [...document.querySelectorAll('button')].find(item => item.textContent === label);
  await vi.waitFor(() => expect(button('Retry')).toBeDefined());
  const download = button('Download');

  expect(download?.disabled).toBe(false);
  download!.click();
  await vi.waitFor(() => expect(document.querySelector('.footer-message')?.textContent).toContain('Click + Add folder'));

  expect(downloadBatch).not.toHaveBeenCalled();

  await put('roots', { id: 'pictures', name: 'Pictures', handle: {} });
  await saveFolder({ id: 'destination', rootId: 'pictures', name: 'Pictures', path: [], order: 0 });
  window.dispatchEvent(new Event('focus'));
  await vi.waitFor(() => expect(document.querySelector('.folder-name')?.textContent).toBe('Pictures'));
  download!.click();
  await vi.waitFor(() => expect(button('Download 1 image')).toBeDefined());
  expect(document.querySelector('#confirm-message')?.textContent).toContain('1 GIF still awaiting conversion');
  expect(downloadBatch).not.toHaveBeenCalled();
  button('Download 1 image')!.click();
  await vi.waitFor(() => expect(vi.mocked(downloadBatch).mock.calls[0]?.[0]).toEqual([photo]));
});
