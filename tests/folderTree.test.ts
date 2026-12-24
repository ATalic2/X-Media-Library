import { describe, expect, it } from 'vitest';
import { scanFolderTree } from '../src/gallery/folderTree';
import type { FolderRecord, RootRecord } from '../src/shared/types';

function directory(name: string, children: Record<string, FileSystemHandle> = {}) {
  const handle = {
    kind: 'directory' as const,
    name,
    queryPermission: async () => 'granted' as const,
    requestPermission: async () => 'granted' as const,
    isSameEntry: async (other: FileSystemHandle) => other === handle,
    async *entries() { for (const entry of Object.entries(children)) yield entry; }
  };
  return handle as unknown as FileSystemDirectoryHandle;
}

describe('scanFolderTree', () => {
  it('finds nested directories and preserves saved folder settings', async () => {
    const leaf = directory('Azrael');
    const child = directory('Characters', { Azrael: leaf, 'cover.jpg': { kind: 'file' } as FileSystemHandle });
    const handle = directory('Saved Pictures', { Characters: child });
    const root: RootRecord = { id: 'root', name: 'Saved Pictures', handle };
    const base: FolderRecord = { id: 'base', name: 'Saved Pictures', rootId: 'root', path: [], order: 0, isDefault: true };
    const existing: FolderRecord = { id: 'characters', name: 'Characters', rootId: 'root', path: ['Characters'], order: 1, color: '#123456', hidden: true };
    const result = await scanFolderTree(root, [base, existing]);

    expect(result).toHaveLength(3);
    expect(result.find(folder => folder.id === 'characters')).toMatchObject({ color: '#123456', hidden: true, available: true });
    expect(result.find(folder => folder.path.join('/') === 'Characters/Azrael')).toMatchObject({ name: 'Azrael', available: true });
    expect(result.some(folder => folder.name === 'cover.jpg')).toBe(false);
  });

  it('marks missing folders unavailable while keeping their IDs', async () => {
    const root: RootRecord = { id: 'root', name: 'Saved Pictures', handle: directory('Saved Pictures') };
    const old: FolderRecord = { id: 'old', name: 'Gone', rootId: 'root', path: ['Gone'], order: 1, hidden: true };

    expect(await scanFolderTree(root, [old])).toEqual([{ ...old, available: false }]);
  });
});
