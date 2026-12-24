import { collectVisiblePostsUntil, extractPost } from './scanPosts';
import { isAllowedXRoute } from './routes';
import { collapseXDrawers } from './xDrawers';
import { scanErrorMessage } from './scanError';
import type { ImageRecord } from '../shared/types';

const STYLE = `
.ic-scan button{font:inherit;cursor:pointer}
.ic-scan-toggle{position:fixed;right:18px;bottom:150px;z-index:2147483640;width:55px;height:55px;display:grid;place-items:center;background:#000;color:#eff3f4;border:1px solid #536471;border-radius:16px;box-shadow:0 0 12px #dbe7ee77;cursor:pointer;transition:background .2s ease,box-shadow .2s ease}
.ic-scan-toggle:hover,.ic-scan-toggle[aria-expanded="true"]{background:#16181c;box-shadow:0 0 16px #dbe7eeaa}
.ic-scan-toggle.is-suppressed{visibility:hidden;pointer-events:none}
.ic-scan-toggle svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ic-scan{position:fixed;right:74px;bottom:150px;z-index:2147483640;width:350px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow-x:hidden;overflow-y:auto;background:#000;color:#e7e9ea;border:1px solid #2f3336;border-radius:16px;box-shadow:0 8px 28px #000a;color-scheme:dark;font:14px/1.4 XVF,TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;display:flex;flex-direction:column;opacity:0;transform:translateY(8px) scale(.97);transform-origin:bottom right;pointer-events:none;transition:opacity .2s ease,transform .2s ease}
.ic-scan button,.ic-scan select{font-family:inherit}
.ic-scan.is-open{opacity:1;transform:translateY(0);pointer-events:auto}
.ic-scan-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ic-scan-header{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:12px 16px;color:#e7e9ea;background:#000;border:0;border-bottom:1px solid #2f3336;border-radius:15px 15px 0 0;text-align:left}
.ic-scan-header:hover{background:#16181c}
.ic-scan-header strong{flex:1;font-size:18px;font-weight:700}
.ic-scan-header svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ic-scan-header .ic-scan-chevron{width:18px;height:18px}
.ic-scan-limit{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 16px;color:#e7e9ea;font-size:14px;border-bottom:1px solid #2f3336}
.ic-scan-limit>span{font-weight:600}
.ic-scan-options{display:flex;flex-direction:column}
.ic-scan-option{display:flex;align-items:center;gap:12px;padding:12px 16px;background:#000;cursor:pointer;transition:background .15s ease}
.ic-scan-option+.ic-scan-option{border-top:1px solid #2f3336}
.ic-scan-option:hover{background:#16181c}
.ic-scan-option.is-selected{background:#0a1720}
.ic-scan-option input{flex:none;width:18px;height:18px;margin:0;accent-color:#1d9bf0}
.ic-scan-option span{display:flex;flex-direction:column;gap:2px;min-width:0}
.ic-scan-option strong{font-size:14px;font-weight:600}
.ic-scan-option small{color:#71767b;font-size:12px;line-height:1.35}
.ic-scan-summary{margin:0;padding:12px 16px;color:#aab8c2;font-size:12px;line-height:1.45;text-align:center;border-top:1px solid #2f3336}
.ic-scan-actions{justify-content:center;padding:0 16px 14px}
.ic-scan-actions button{min-height:36px;padding:7px 16px;border-radius:999px;font-size:14px;font-weight:700}
.ic-scan-primary{color:#0f1419;background:#eff3f4;border:1px solid #eff3f4}
.ic-scan-primary:hover:not(:disabled){background:#d7dbdc}
.ic-scan-stop{color:#eff3f4;background:#000;border:1px solid #536471}
.ic-scan-stop:hover{background:#16181c}
.ic-scan-actions button:disabled{opacity:.55;cursor:default}
.ic-scan-status{display:block;color:#aab8c2;font-size:12px;line-height:1.4;text-align:center;border-top:1px solid #2f3336;padding:12px 16px}
.ic-scan-status[hidden]{display:none}
.ic-scan select{max-width:120px;padding:5px 8px;background:#000;color:#e7e9ea;border:1px solid #536471;border-radius:999px;font-size:14px;cursor:pointer}
.ic-scan select:hover{background:#16181c}
.ic-scan select:focus-visible,.ic-scan button:focus-visible,.ic-scan-option:focus-within{outline:2px solid #1d9bf0;outline-offset:-2px}
.ic-scan-toggle{background:var(--ic-bg,#fff);color:var(--ic-text,#0f1419);border-color:var(--ic-outline,#cfd9de);box-shadow:0 0 12px var(--ic-glow,#53647166)}
.ic-scan-toggle:hover,.ic-scan-toggle[aria-expanded="true"]{background:var(--ic-hover,#f7f9f9);box-shadow:0 0 16px var(--ic-glow,#53647166)}
.ic-scan{background:var(--ic-bg,#fff);color:var(--ic-text,#0f1419);border-color:var(--ic-border,#cfd9de);color-scheme:var(--ic-scheme,light)}
.ic-scan-header{background:var(--ic-bg,#fff);color:var(--ic-text,#0f1419);border-bottom-color:var(--ic-border,#cfd9de)}
.ic-scan-header:hover,.ic-scan-option:hover,.ic-scan-stop:hover,.ic-scan select:hover{background:var(--ic-hover,#f7f9f9)}
.ic-scan-limit,.ic-scan-option+.ic-scan-option,.ic-scan-summary,.ic-scan-status{border-color:var(--ic-border,#cfd9de)}
.ic-scan-limit{color:var(--ic-text,#0f1419)}
.ic-scan-option{background:var(--ic-bg,#fff)}
.ic-scan-option.is-selected{background:var(--ic-selected,#e8f5fd)}
.ic-scan-option input{accent-color:var(--ic-accent,#1d9bf0)}
.ic-scan-option small,.ic-scan-summary,.ic-scan-status{color:var(--ic-muted,#536471)}
.ic-scan-primary{color:var(--ic-bg,#fff);background:var(--ic-text,#0f1419);border-color:var(--ic-text,#0f1419)}
.ic-scan-primary:hover:not(:disabled){background:var(--ic-primary-hover,#35434d)}
.ic-scan-stop,.ic-scan select{background:var(--ic-bg,#fff);color:var(--ic-text,#0f1419);border-color:var(--ic-outline,#cfd9de)}
.ic-scan select:focus-visible,.ic-scan button:focus-visible,.ic-scan-option:focus-within{outline-color:var(--ic-accent,#1d9bf0)}
.ic-scan[hidden],.ic-scan-toggle[hidden]{display:none!important}
`;

const style = document.createElement('style'); style.textContent = STYLE; document.documentElement.append(style);
const isAllowedPage = () => isAllowedXRoute(location.href);
function send(images: ImageRecord[]): Promise<{ added: number; duplicate: number; error?: string }> { return chrome.runtime.sendMessage({ type: 'collect', images }); }

let timer = 0;
const observer = new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(() => { syncRoute(); syncFloatingPosition(); }, 150); });
observer.observe(document.documentElement, { childList: true, subtree: true });

const extensionName = chrome.runtime.getManifest().name;
const toggle = document.createElement('button'); toggle.className = 'ic-scan-toggle'; toggle.type = 'button';
toggle.setAttribute('aria-label', `Open ${extensionName} scan`); toggle.setAttribute('aria-expanded', 'false');
toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="1"/><path d="m4 17 5-5 3 3 3-3 5 5"/></svg>';

const bar = document.createElement('div'); bar.className = 'ic-scan'; bar.id = 'ic-scan-panel'; bar.inert = true; bar.setAttribute('aria-hidden', 'true');
toggle.setAttribute('aria-controls', bar.id);
const title = document.createElement('strong'); title.textContent = extensionName;
const count = document.createElement('select');
for (const value of [10, 25, 50, 100, 0]) { const option = document.createElement('option'); option.value = String(value); option.textContent = value ? `${value} posts` : 'No limit'; count.append(option); }

function scanOption(input: HTMLInputElement, label: string, description: string) {
  const row = document.createElement('label'); row.className = 'ic-scan-option';
  const copy = document.createElement('span');
  const heading = document.createElement('strong'); heading.textContent = label;
  const detail = document.createElement('small'); detail.textContent = description;

  copy.append(heading, detail); row.append(input, copy);
  return row;
}

const auto = document.createElement('input'); auto.type = 'checkbox';
const autoLabel = scanOption(auto, 'Auto-scroll', 'Load more posts while scanning');
const known = document.createElement('input'); known.type = 'checkbox';
const knownLabel = scanOption(known, 'Stop at saved image', 'Finish the post containing a previous download');

const scanButton = document.createElement('button'); scanButton.className = 'ic-scan-primary'; scanButton.textContent = 'Scan page';
const stopButton = document.createElement('button'); stopButton.className = 'ic-scan-stop'; stopButton.textContent = 'Stop'; stopButton.hidden = true;
const summary = document.createElement('p'); summary.className = 'ic-scan-summary';
const status = document.createElement('span'); status.className = 'ic-scan-status'; status.hidden = true;

const heading = document.createElement('button'); heading.type = 'button'; heading.className = 'ic-scan-header'; heading.setAttribute('aria-label', `Collapse ${extensionName}`);
heading.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="10" r="1"/><path d="m4 17 5-5 3 3 3-3 5 5"/></svg>';
const chevron = document.createElement('span'); chevron.innerHTML = '<svg class="ic-scan-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg>';
heading.append(title, chevron); heading.onclick = () => setScanOpen(false);

const limitRow = document.createElement('div'); limitRow.className = 'ic-scan-limit';
const limitLabel = document.createElement('span'); limitLabel.textContent = 'Posts to scan'; limitRow.append(limitLabel, count);
const options = document.createElement('div'); options.className = 'ic-scan-options'; options.append(autoLabel, knownLabel);
const actions = document.createElement('div'); actions.className = 'ic-scan-row ic-scan-actions'; actions.append(scanButton, stopButton);
bar.append(heading, limitRow, options, summary, actions, status); document.body.append(toggle, bar);

type Color = [number, number, number];
const xAccentColors: Record<string, Color> = {
  blue500: [29, 155, 240], yellow500: [255, 212, 0], magenta500: [249, 24, 128],
  purple500: [120, 86, 255], orange500: [255, 122, 0], green500: [0, 186, 124]
};
let selectedXAccent: Color | null = null;
window.addEventListener('image-collector-x-theme', event => {
  const name = (event as CustomEvent<unknown>).detail;
  if (typeof name !== 'string' || !Object.hasOwn(xAccentColors, name)) return;

  selectedXAccent = xAccentColors[name];
  syncTheme();
});

function readColor(value: string): Color | null {
  if (!/^rgba?\(/.test(value)) return null;
  const numbers = value.match(/[\d.]+/g)?.map(Number) || [];
  if (numbers.length < 3 || (numbers.length > 3 && numbers[3] < .95)) return null;
  return [numbers[0], numbers[1], numbers[2]];
}

const rgb = (color: Color) => `rgb(${color.map(value => Math.round(value)).join(', ')})`;
const blend = (front: Color, back: Color, amount: number): Color => front.map((value, index) => value * amount + back[index] * (1 - amount)) as Color;
const luminance = (color: Color) => {
  const channels = color.map(value => { const s = value / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; });
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
};
const contrast = (a: Color, b: Color) => { const first = luminance(a), second = luminance(b); return (Math.max(first, second) + .05) / (Math.min(first, second) + .05); };

function pageBackground(): Color | null {
  // X changes the page theme at the root. A mounted column can retain its
  // previous background until X rerenders it, so prefer the page itself.
  for (const node of [document.documentElement, document.body, document.querySelector('[data-testid="primaryColumn"]'), document.querySelector('main')]) {
    if (!node) continue;
    const color = readColor(getComputedStyle(node).backgroundColor);
    if (color) return color;
  }
  return null;
}
let lastTheme = '';
function syncTheme() {
  const background = pageBackground() || [255, 255, 255] as Color;
  const sample = document.querySelector('[data-testid="tweetText"]') || document.querySelector('[data-testid="primaryColumn"]') || document.body;
  const sampledText = sample && readColor(getComputedStyle(sample).color);
  const lightText: Color = [231, 233, 234], darkText: Color = [15, 20, 25];
  const dark = contrast(lightText, background) > contrast(darkText, background);
  const fallbackText = dark ? lightText : darkText;
  const textColor = sampledText && contrast(sampledText, background) >= 4.5 ? sampledText : fallbackText;

  let accent: Color = selectedXAccent || [29, 155, 240];
  if (!selectedXAccent) {
    for (const link of document.querySelectorAll('[data-testid="tweetText"] a, [data-testid="sidebarColumn"] a, main a[href]')) {
      const candidate = readColor(getComputedStyle(link).color);
      if (!candidate || contrast(candidate, background) < 3) continue;
      if (Math.hypot(...candidate.map((value, index) => value - textColor[index])) < 90) continue;
      accent = candidate; break;
    }
  }

  const originalAccent = accent;
  for (let amount = .1; contrast(accent, background) < 3 && amount <= 1; amount += .1) accent = blend(textColor, originalAccent, amount);
  const theme = [background, textColor, accent].map(rgb).join('|');
  if (theme === lastTheme) return;
  lastTheme = theme;

  const colors = {
    '--ic-bg': rgb(background), '--ic-text': rgb(textColor), '--ic-muted': rgb(blend(textColor, background, .55)),
    '--ic-border': rgb(blend(textColor, background, .2)), '--ic-outline': rgb(blend(textColor, background, .35)),
    '--ic-hover': rgb(blend(textColor, background, .08)), '--ic-selected': rgb(blend(accent, background, .12)),
    '--ic-accent': rgb(accent), '--ic-primary-hover': rgb(blend(textColor, background, .85)),
    '--ic-glow': `rgba(${textColor.join(', ')}, .38)`, '--ic-scheme': dark ? 'dark' : 'light'
  };

  for (const element of [bar, toggle]) for (const [name, value] of Object.entries(colors)) element.style.setProperty(name, value);
  void chrome.storage.local.set({ xTheme: colors }).catch(() => {});
}

window.dispatchEvent(new Event('image-collector-theme-ready'));
syncTheme();

let themeFrame = 0;
const scheduleThemeSync = () => {
  if (themeFrame) cancelAnimationFrame(themeFrame);
  themeFrame = requestAnimationFrame(() => { themeFrame = 0; syncTheme(); });
};

const themeObserver = new MutationObserver(scheduleThemeSync);
for (const node of [document.documentElement, document.body, document.querySelector('#react-root')?.firstElementChild]) {
  if (node) themeObserver.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
}
window.addEventListener('focus', scheduleThemeSync);

function updateScanSummary() {
  autoLabel.classList.toggle('is-selected', auto.checked);
  knownLabel.classList.toggle('is-selected', known.checked);

  const limit = Number(count.value);
  summary.textContent = auto.checked
    ? limit ? `Scroll down and scan up to ${limit} posts.` : 'Scroll down and scan until no new posts load.'
    : limit ? `Scan up to ${limit} posts already loaded.` : 'Scan all posts already loaded.';
  if (known.checked) summary.textContent += ' Stop after the first post containing a previous download.';
  if (!scanButton.disabled) status.hidden = true;
  if (bar.classList.contains('is-open')) syncFloatingPosition();
}

auto.addEventListener('change', updateScanSummary);
known.addEventListener('change', updateScanSummary);
count.addEventListener('change', updateScanSummary);
updateScanSummary();

function syncFloatingPosition() {
  const grok = document.querySelector<HTMLElement>('[data-testid="GrokDrawer"]');
  const grokHeader = document.querySelector<HTMLElement>('[data-testid="GrokDrawerHeader"]');
  const chat = document.querySelector<HTMLElement>('[data-testid="chat-drawer-root"]');
  const grokRect = grok?.getBoundingClientRect();
  const chatRect = chat?.getBoundingClientRect();

  const headerHeight = grokHeader?.getBoundingClientRect().height || chatRect?.height || 55;
  const size = Math.max(48, Math.min(64, headerHeight));
  const measuredGap = grokRect && chatRect ? chatRect.top - grokRect.bottom : 20;
  const gap = measuredGap >= 0 && measuredGap <= 48 ? measuredGap : 20;

  toggle.style.width = `${size}px`; toggle.style.height = `${size}px`;
  if (grokRect?.width && grokRect.height) {
    toggle.style.right = 'auto'; toggle.style.bottom = 'auto';
    toggle.style.left = `${Math.max(8, Math.min(window.innerWidth - size - 8, grokRect.right - size))}px`;
    toggle.style.top = `${Math.max(8, Math.min(window.innerHeight - size - 8, grokRect.top - size - gap))}px`;
  } else if (chatRect?.width && chatRect.height) {
    toggle.style.right = 'auto'; toggle.style.bottom = 'auto';
    toggle.style.left = `${Math.max(8, Math.min(window.innerWidth - size - 8, chatRect.right - size))}px`;
    toggle.style.top = `${Math.max(8, Math.min(window.innerHeight - size - 8, chatRect.top - size - 20))}px`;
  } else {
    toggle.style.left = 'auto'; toggle.style.top = 'auto';
    toggle.style.right = '18px'; toggle.style.bottom = '150px';
  }

  const buttonRect = toggle.getBoundingClientRect();
  const panelWidth = bar.offsetWidth, panelHeight = bar.offsetHeight;
  const panelLeft = Math.max(8, Math.min(window.innerWidth - panelWidth - 8, buttonRect.right - panelWidth));
  const aboveTop = buttonRect.bottom - panelHeight;
  const panelTop = aboveTop >= 8 ? aboveTop : buttonRect.top;
  bar.style.right = 'auto'; bar.style.bottom = 'auto';
  bar.style.left = `${panelLeft}px`;
  bar.style.top = `${Math.max(8, Math.min(window.innerHeight - panelHeight - 8, panelTop))}px`;
}

function setScanOpen(open: boolean) {
  const focusWasInside = bar.contains(document.activeElement);
  bar.classList.toggle('is-open', open); bar.inert = !open; bar.setAttribute('aria-hidden', String(!open));
  toggle.classList.toggle('is-suppressed', open); toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? `${extensionName} scan open` : `Open ${extensionName} scan`);
  if (open) heading.focus(); else if (focusWasInside) toggle.focus();
}

toggle.onclick = () => {
  if (bar.classList.contains('is-open')) { setScanOpen(false); return; }
  collapseXDrawers();
  syncFloatingPosition(); setScanOpen(true);
  window.setTimeout(syncFloatingPosition, 250);
};
document.addEventListener('pointerdown', event => { if (event.target instanceof Node && !toggle.contains(event.target) && !bar.contains(event.target)) setScanOpen(false); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') setScanOpen(false); });

let stopped = false;
let wasAllowed = isAllowedPage(); bar.hidden = !wasAllowed; toggle.hidden = !wasAllowed;
syncFloatingPosition();
function syncRoute() { const allowed = isAllowedPage(); if (allowed === wasAllowed) return; wasAllowed = allowed; bar.hidden = !allowed; toggle.hidden = !allowed; if (!allowed) { stopped = true; setScanOpen(false); } }
window.setInterval(() => { syncRoute(); if (isAllowedPage()) syncFloatingPosition(); }, 250);
window.addEventListener('resize', syncFloatingPosition);

stopButton.onclick = () => { stopped = true; status.textContent = 'Stopping scan…'; };
scanButton.onclick = async () => {
  if (!isAllowedPage()) return;

  syncTheme();
  const shouldScroll = auto.checked;
  const stopAtSaved = known.checked;
  stopped = false; scanButton.disabled = true; scanButton.textContent = 'Scanning…'; stopButton.hidden = false;
  auto.disabled = true; known.disabled = true; count.disabled = true;
  status.hidden = false; status.textContent = 'Starting scan…';

  const limit = Number(count.value) || Infinity; const seenPosts = new Set<string>(); const found = new Map<string, ImageRecord>(); let idle = 0, added = 0, duplicate = 0, hitDownloaded: string | null = null;
  try {
    while (!stopped && isAllowedPage() && seenPosts.size < limit) {
      const before = seenPosts.size;
      const articles = [...document.querySelectorAll('article[data-testid="tweet"]')];
      let downloaded = new Set<string>();
      if (stopAtSaved) {
        const mediaIds = [...new Set(articles.flatMap(article => extractPost(article).map(image => image.mediaId)))];
        const reply: { mediaIds?: string[]; error?: string } = await chrome.runtime.sendMessage({ type: 'downloadedIds', mediaIds });
        if (reply.error) throw new Error(reply.error);
        downloaded = new Set(reply.mediaIds || []);
      }

      const scan = collectVisiblePostsUntil(articles, seenPosts, found, limit, downloaded);
      if (scan.newImages.length) { const saved = await send(scan.newImages); if (saved.error) throw new Error(saved.error); added += saved.added; duplicate += saved.duplicate; }
      status.textContent = `${seenPosts.size} posts · ${found.size} media found · ${added} added`;
      if (scan.stoppedAt) { hitDownloaded = scan.stoppedAt; break; }
      if (!shouldScroll || seenPosts.size >= limit) break;

      idle = seenPosts.size === before ? idle + 1 : 0;
      if (idle >= 4) break;
      window.scrollBy(0, window.innerHeight * 0.85);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    status.textContent = stopped ? `Stopped after ${seenPosts.size} posts · ${added} added` : hitDownloaded ? `Reached a previous download · ${added} added` : `Scanned ${seenPosts.size} posts · ${added} added · ${duplicate} already saved`;
    if (!stopped && isAllowedPage()) {
      const reply: { error?: string } = await chrome.runtime.sendMessage({ type: 'openGallery' });
      if (reply.error) throw new Error(reply.error);
    }
  } catch (error) { status.textContent = scanErrorMessage(error); }
  finally { scanButton.disabled = false; scanButton.textContent = 'Scan page'; stopButton.hidden = true; auto.disabled = false; known.disabled = false; count.disabled = false; syncFloatingPosition(); }
};
