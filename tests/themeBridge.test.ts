import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

it('publishes X accent changes when its settings store changes', async () => {
  let themeColor = 'orange500';
  let notify = () => {};
  const host = document.createElement('div');
  Object.defineProperty(host, '__reactProps$test', { enumerable: true, value: { children: { props: { children: { props: { store: { getState: () => ({ settings: { local: { themeColor } } }), subscribe: (listener: () => void) => { notify = listener; return () => {}; } } } } } } } });
  const root = document.createElement('div'); root.id = 'react-root'; root.append(host); document.body.append(root);
  const seen: string[] = [];
  window.addEventListener('image-collector-x-theme', event => seen.push((event as CustomEvent<string>).detail));
  await import('../src/popup/themeBridge');

  expect(seen).toEqual(['orange500']);
  window.dispatchEvent(new Event('image-collector-theme-ready'));

  expect(seen.at(-1)).toBe('orange500');
  themeColor = 'purple500';
  notify();

  expect(seen.at(-1)).toBe('purple500');
});
