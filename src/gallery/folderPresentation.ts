import type { FolderRecord, RootRecord } from '../shared/types';

export const folderColors = ['#63c4d8', '#f49b7c', '#aa9cf3', '#72d6a3', '#f2c16b', '#ed81be'];

export function destinationColor(folder: FolderRecord) {
  if (folder.color && /^#[0-9a-f]{6}$/i.test(folder.color)) return folder.color;

  let hash = 0;
  for (const character of folder.id) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return folderColors[(hash >>> 0) % folderColors.length];
}

export function destinationLabel(folder: FolderRecord, roots: RootRecord[]) {
  return [roots.find(root => root.id === folder.rootId)?.name || folder.name, ...folder.path].join(' / ');
}
