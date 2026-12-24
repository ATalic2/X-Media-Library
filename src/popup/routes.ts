export function isAllowedXRoute(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return false; }

  return url.protocol === 'https:' && url.hostname === 'x.com' && /^\/i\/history(?:\/likes)?\/?$/.test(url.pathname);
}
