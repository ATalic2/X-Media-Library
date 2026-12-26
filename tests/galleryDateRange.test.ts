import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { addImages, put } from '../src/shared/db';
import type { ImageRecord } from '../src/shared/types';

afterEach(() => vi.unstubAllGlobals());

it('filters by inclusive local collection or download dates, with either endpoint optional', async () => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } } });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  document.body.innerHTML = '<div id="root"></div>';

  const timestamps = ['2026-03-28T23:59:59.999', '2026-03-29T00:00:00',
    '2026-03-29T23:59:59.999', '2026-03-30T00:00:00'].map(date => new Date(date).getTime());
  const photos: ImageRecord[] = timestamps.map((collectedAt, i) => ({
    mediaId: String(i), author: 'artist', format: 'jpg', postId: '1', postUrl: '', previewUrl: '',
    originalUrl: '', collectedAt, folderId: null, status: 'pending'
  }));
  await addImages(photos);
  await put('history', { ...photos[0], mediaId: 'saved', downloadedAt: timestamps[2], filename: 'saved.jpg', folderName: 'Pictures' });
  await put('history', { ...photos[1], mediaId: 'later', downloadedAt: timestamps[3], filename: 'later.jpg', folderName: 'Pictures' });
  await import('../src/gallery/gallery');

  const button = (text: string) => [...document.querySelectorAll('button')].find(el => el.textContent === text)!;
  const cards = (count: number) => vi.waitFor(() => expect(document.querySelectorAll('.card, .history-card')).toHaveLength(count));
  const setDate = (label: string, value: string) => {
    const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type=date]')];
    const input = inputs.find(el => el.labels?.[0].textContent?.trim() === label)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  await cards(4);
  const trigger = document.querySelector<HTMLButtonElement>('.date-range-trigger')!;
  expect(trigger.textContent).toBe('Date range');
  trigger.click();
  await vi.waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('true'));
  setDate('To', '2026-03-29');
  await cards(3);
  setDate('From', '2026-03-29');
  await cards(2);
  expect(trigger.textContent).toBe('29 Mar 2026');
  button('Done').click();
  await vi.waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
  expect(document.activeElement).toBe(trigger);
  expect(button('Download matches (2)')).toBeTruthy();
  button('Select all').click();
  await vi.waitFor(() => expect(document.querySelectorAll('.card.selected')).toHaveLength(2));

  button('History (2)').click();
  await vi.waitFor(() => expect(document.querySelector('.history-select strong')?.textContent).toBe('saved.jpg'));
  await cards(1);
  trigger.click();
  await vi.waitFor(() => expect(document.querySelector('.date-filters')).toBeTruthy());
  setDate('To', '');
  await cards(2);
  expect(trigger.textContent).toBe('From 29 Mar 2026');
  setDate('To', '2026-03-28');
  await cards(0);
  expect(document.querySelector('.date-filters [role=status]')?.textContent).toContain('end date');
  button('Clear dates').click();
  await cards(2);
  expect(trigger.textContent).toBe('Date range');
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await vi.waitFor(() => expect(document.querySelector('.date-filters')).toBeNull());
  expect(document.querySelector('.history-retention select')).toHaveProperty('value', '0');
});
