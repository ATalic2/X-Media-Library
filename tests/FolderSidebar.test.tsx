import 'fake-indexeddb/auto';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FolderSidebar } from '../src/gallery/FolderSidebar';
import { folders, saveFolder } from '../src/shared/db';
import type { FolderRecord } from '../src/shared/types';

it('restores the collapsed tree and changes the default through a child folder menu', async () => {
  const parent: FolderRecord = { id: 'art', rootId: 'disk', name: 'Art', path: [], order: 0 };
  const child = { ...parent, id: 'photos', name: 'Photos', path: ['Photos'], order: 1 };
  await saveFolder(parent);
  await saveFolder(child);
  localStorage.setItem('image-collector-collapsed-folders', JSON.stringify([parent.id]));

  const container = document.createElement('div');
  const root = createRoot(container);
  const findButton = (label: string) => Array.from(container.querySelectorAll('button'))
    .find(button => (button.getAttribute('aria-label') || button.textContent) === label);

  const render = async () => {
    root.render(<FolderSidebar folders={await folders()} roots={[{ id: 'disk', name: 'Art', handle: {} as FileSystemDirectoryHandle }]}
      images={[]} selectedCount={0} recentFolderId={null} running={false} assign={vi.fn()}
      refresh={render} setNotice={vi.fn()} setConfirmation={vi.fn()}/>);
  };

  try {
    await render();
    await vi.waitFor(() => expect(findButton('Expand Art')).toBeDefined());

    findButton('Expand Art')!.click();
    await vi.waitFor(() => expect(findButton('Options for Photos')?.closest('[hidden]')).toBeNull());

    findButton('Options for Photos')!.click();
    await vi.waitFor(() => expect(findButton('Set as default')).toBeDefined());

    findButton('Set as default')!.click();
    await vi.waitFor(() => expect(container.querySelector('.subfolder .folder-meta')?.textContent).toBe('Default'));
    expect((await folders()).filter(folder => folder.isDefault).map(folder => folder.id)).toEqual([child.id]);
  } finally {
    root.unmount();
    localStorage.removeItem('image-collector-collapsed-folders');
  }
});
