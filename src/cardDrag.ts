export const CARD_DRAG_TYPE = 'application/x-image-collector-items';

export function draggedCardIds(id: string, selected: ReadonlySet<string>): string[] {
  return selected.has(id) ? [...selected] : [id];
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
