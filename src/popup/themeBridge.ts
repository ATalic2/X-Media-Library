const themeNames = new Set(['blue500', 'yellow500', 'magenta500', 'purple500', 'orange500', 'green500']);

type ThemeStore = {
  getState: () => { settings?: { local?: { themeColor?: unknown } } };
  subscribe?: (listener: () => void) => () => void;
};

function findStore(): ThemeStore | null {
  const host = document.querySelector('#react-root')?.firstElementChild;
  if (!host) return null;
  const reactKey = Object.keys(host).find(key => key.startsWith('__reactProps$'));
  if (!reactKey) return null;

  const queue: unknown[] = [(host as unknown as Record<string, unknown>)[reactKey]];
  const seen = new Set<unknown>();
  for (let checked = 0; queue.length && checked < 80; checked++) {
    const value = queue.shift();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);

    const node = value as Record<string, unknown>;
    const store = node.store as ThemeStore | undefined;
    if (typeof store?.getState === 'function') return store;

    for (const key of ['children', 'props', 'value']) {
      const child = node[key];
      if (Array.isArray(child)) queue.push(...child);
      else if (child && typeof child === 'object') queue.push(child);
    }
  }
  return null;
}

let store: ThemeStore | null = null;
let unsubscribe: (() => void) | undefined;
let lastAccent = '';

function publishAccent(force = false) {
  try {
    const name = store?.getState()?.settings?.local?.themeColor;
    if (typeof name !== 'string' || !themeNames.has(name) || (!force && name === lastAccent)) return;

    lastAccent = name;
    window.dispatchEvent(new CustomEvent('image-collector-x-theme', { detail: name }));
  } catch { /* X may replace its settings store while rendering. */ }
}

function connectStore() {
  try {
    const found = findStore();
    if (!found || found === store) return;

    unsubscribe?.();
    store = found;
    unsubscribe = found.subscribe?.(() => publishAccent());
    publishAccent(true);
  } catch { /* X may replace its React tree while rendering. */ }
}

window.addEventListener('image-collector-theme-ready', () => {
  connectStore();
  publishAccent(true);
});
connectStore();

const observer = new MutationObserver(records => {
  if (!store || records.some(record => record.target instanceof Element && record.target.id === 'react-root')) connectStore();
});
observer.observe(document.documentElement, { childList: true, subtree: true });

export {};
