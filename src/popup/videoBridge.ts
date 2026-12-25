import { rememberVideoVariants, serveVideoVariants, type VariantCache } from './videoVariants';

const cache: VariantCache = new Map();
serveVideoVariants(cache);

function isTimelineResponse(url: string) {
  return /^https:\/\/(?:x\.com\/(?:i\/)?api|api\.x\.com)\/graphql\/[^/?#]+\/(?:Likes|Bookmarks|BookmarkFolderTimeline)(?:[?#]|$)/.test(url);
}

const originalFetch = window.fetch;
window.fetch = function (...args) {
  const request = originalFetch.apply(this, args);
  void request.then(response => {
    if (response.ok && isTimelineResponse(response.url)) {
      return response.clone().json().then(payload => rememberVideoVariants(payload, cache));
    }
  }).catch(() => { /* The page handles its own failed or cancelled requests. */ });
  return request;
};

const originalSend = XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.send = function (body) {
  const onLoad = () => {
    if (!isTimelineResponse(this.responseURL) || this.status !== 200) return;
    try {
      if (this.responseType === 'json') rememberVideoVariants(this.response, cache);
      else if (!this.responseType || this.responseType === 'text') rememberVideoVariants(JSON.parse(this.responseText), cache);
    } catch { /* Ignore incomplete or non-JSON responses. */ }
  };
  this.addEventListener('loadend', onLoad, { once: true });
  try {
    return originalSend.call(this, body);
  } catch (error) {
    this.removeEventListener('loadend', onLoad);
    throw error;
  }
};
