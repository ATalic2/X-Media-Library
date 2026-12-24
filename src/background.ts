import { addImages, downloadedIds } from './shared/db';
import type { ImageRecord } from './shared/types';

async function openGallery() {
  const url = chrome.runtime.getURL('gallery.html');
  const [gallery] = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.TAB],
    documentUrls: [url],
  });

  if (gallery) {
    await chrome.tabs.update(gallery.tabId, { active: true });
    await chrome.windows.update(gallery.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

chrome.action.onClicked.addListener(() => { void openGallery(); });
chrome.runtime.onMessage.addListener((message: { type: string; images?: ImageRecord[]; mediaIds?: string[] }, _sender, sendResponse) => {
  if (message.type === 'collect' && Array.isArray(message.images)) { void addImages(message.images).then(sendResponse, error => sendResponse({ error: String(error) })); return true; }
  if (message.type === 'downloadedIds' && Array.isArray(message.mediaIds)) { void downloadedIds(message.mediaIds).then(ids => sendResponse({ mediaIds: ids }), error => sendResponse({ error: String(error) })); return true; }
  if (message.type === 'openGallery') { void openGallery().then(() => sendResponse({ ok: true }), error => sendResponse({ error: String(error) })); return true; }

  return false;
});
