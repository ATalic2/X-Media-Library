import type { FolderRecord, RootRecord } from '../shared/types';

export const folderKey = (rootId: string, path: string[]) => JSON.stringify([rootId, path]);

export async function scanFolderTree(root: RootRecord, current: FolderRecord[]): Promise<FolderRecord[]> {
  if (await root.handle.queryPermission({ mode: 'read' }) !== 'granted' && await root.handle.requestPermission({ mode: 'read' }) !== 'granted') {
    throw new Error(`Folder permission was denied: ${root.name}`);
  }

  const known = new Map(current.filter(folder => folder.rootId === root.id).map(folder => [folderKey(root.id, folder.path), folder]));
  const found = new Map<string, FolderRecord>();
  const rootFolder = known.get(folderKey(root.id, []));
  if (rootFolder) found.set(folderKey(root.id, []), { ...rootFolder, available: true });

  const visit = async (directory: FileSystemDirectoryHandle, path: string[], ancestors: FileSystemDirectoryHandle[]) => {
    const children: [string, FileSystemDirectoryHandle][] = [];
    for await (const [name, handle] of directory.entries()) if (handle.kind === 'directory') children.push([name, handle as FileSystemDirectoryHandle]);
    children.sort(([a], [b]) => a.localeCompare(b));

    for (const [name, handle] of children) {
      if ((await Promise.all(ancestors.map(ancestor => ancestor.isSameEntry(handle)))).some(Boolean)) continue;

      const childPath = [...path, name];
      const key = folderKey(root.id, childPath);
      const existing = known.get(key);
      found.set(key, existing ? { ...existing, available: true } : { id: crypto.randomUUID(), name, rootId: root.id, path: childPath, order: current.length + found.size, available: true });
      await visit(handle, childPath, [...ancestors, handle]);
    }
  };

  await visit(root.handle, [], [root.handle]);
  return current.filter(folder => folder.rootId === root.id).map(folder => found.get(folderKey(root.id, folder.path)) || { ...folder, available: false }).concat([...found.values()].filter(folder => !known.has(folderKey(root.id, folder.path))));
}
