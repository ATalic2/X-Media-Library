function isExpanded(root: HTMLElement) {
  return Math.max(root.getBoundingClientRect().height, Number.parseFloat(root.style.height) || 0) > 90;
}

export function collapseXDrawers(doc: Document = document) {
  const grok = doc.querySelector<HTMLElement>('[data-testid="GrokDrawer"]');
  if (grok && isExpanded(grok)) grok.querySelector<HTMLButtonElement>('button[aria-label="Collapse"]')?.click();

  const chat = doc.querySelector<HTMLElement>('[data-testid="chat-drawer-root"]');
  if (chat && isExpanded(chat)) {
    chat.querySelector<HTMLButtonElement>('button[aria-label="Collapse"], button[aria-label="Minimize"], button[data-testid="chat-drawer-main"]')?.click();
  }
}
