import { mediaTypeOf } from '../shared/media';
import type { FolderRecord, ImageRecord } from '../shared/types';

function quantity(count: number, label: string) {
  return `${count} ${label}${count === 1 ? '' : 's'}`;
}

export function planDownload(matches: ImageRecord[], page: ImageRecord[], folders: FolderRecord[], gifReady: (id: string) => boolean) {
  const onPage = new Set(page.map(item => item.mediaId));
  const destinations = new Set(folders.filter(folder => !folder.isDefault).map(folder => folder.id));
  const items: ImageRecord[] = [];
  const counts = { image: 0, gif: 0, video: 0 };
  let current = 0;
  let other = 0;
  let waiting = 0;

  for (const item of matches) {
    const here = onPage.has(item.mediaId);
    if (!here && (!item.folderId || !destinations.has(item.folderId))) continue;
    if (item.mediaType === 'gif' && !gifReady(item.mediaId)) {
      waiting++;
      continue;
    }

    items.push(item);
    counts[mediaTypeOf(item)]++;
    if (here) current++;
    else other++;
  }

  const types = (['image', 'gif', 'video'] as const)
    .filter(type => counts[type] > 0)
    .map(type => quantity(counts[type], type === 'gif' ? 'GIF' : type));
  const label = types.length === 1 ? types[0] : quantity(items.length, 'item');
  const lines = [];
  if (types.length > 1) lines.push(types.join(', ') + '.');
  lines.push(`${current} on this page and ${other} assigned to non-default folders on other pages.`);
  if (matches.length > page.length) lines.push('Off-page items using the default folder stay in Collection.');
  if (waiting) lines.push(`${quantity(waiting, 'GIF')} still awaiting conversion.`);
  return { items, label, message: lines.join('\n') };
}
