export const CARD_DRAG_TYPE = 'application/x-image-collector-items';

export function draggedCardIds(id: string, selected: ReadonlySet<string>): string[] {
  return selected.has(id) ? [...selected] : [id];
}

export function setCardDragPreview(card: HTMLElement, transfer: DataTransfer) {
  const media = card.querySelector<HTMLImageElement | HTMLVideoElement>('.thumb img, .thumb video');
  if (!media) return;

  const isVideo = media instanceof HTMLVideoElement;
  if (isVideo && media.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const width = isVideo ? media.videoWidth : media.naturalWidth;
  const height = isVideo ? media.videoHeight : media.naturalHeight;
  if (!width || !height) return;

  const scale = Math.min(1, 160 / Math.max(width, height));
  const preview = document.createElement('canvas');
  preview.width = Math.max(1, Math.round(width * scale));
  preview.height = Math.max(1, Math.round(height * scale));
  const context = preview.getContext('2d');
  if (!context) return;
  context.drawImage(media, 0, 0, preview.width, preview.height);

  // Chromium snapshots the rendered element after the dragstart handler returns.
  preview.className = 'card-drag-preview';
  document.body.append(preview);
  transfer.setDragImage(preview, Math.floor(preview.width / 2), Math.floor(preview.height / 2));
  setTimeout(() => preview.remove(), 0);
}

export function droppedCardIds(group: string, single: string): string[] {
  if (group) {
    try {
      const parsed: unknown = JSON.parse(group);
      if (Array.isArray(parsed) && parsed.every(value => typeof value === 'string')) return [...new Set(parsed)];
    } catch { /* Fall back to the single card. */ }
  }

  return single ? [single] : [];
}
