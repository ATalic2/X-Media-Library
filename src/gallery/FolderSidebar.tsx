import React, { useEffect, useState } from 'react';
import { CARD_DRAG_TYPE, droppedCardIds } from './cardDrag';
import { folders as loadFolders, roots as loadRoots, put, remove, saveFolder, setDefaultFolder } from '../shared/db';
import { destinationColor, destinationLabel, folderColors } from './folderPresentation';
import { scanFolderTree } from './folderTree';
import type { FolderRecord, ImageRecord, RootRecord } from '../shared/types';

export type Confirmation = { title: string; message: string; confirmLabel: string; action: () => Promise<void> };

interface FolderSidebarProps {
  folders: FolderRecord[];
  roots: RootRecord[];
  images: ImageRecord[];
  selectedCount: number;
  recentFolderId: string | null;
  running: boolean;
  assign: (folderId: string, mediaIds?: string[]) => Promise<void>;
  refresh: () => Promise<unknown>;
  setNotice: (message: string) => void;
  setConfirmation: (confirmation: Confirmation) => void;
}

export function FolderSidebar({
  folders, roots, images, selectedCount, recentFolderId, running, assign, refresh, setNotice, setConfirmation
}: FolderSidebarProps) {
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem('image-collector-collapsed-folders') || '[]');
      return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []);
    } catch { return new Set(); }
  });

  const [dropFolderId, setDropFolderId] = useState<string | null>(null);
  useEffect(() => {
    const clearDropFolder = () => setDropFolderId(null);
    document.addEventListener('dragend', clearDropFolder);
    return () => document.removeEventListener('dragend', clearDropFolder);
  }, []);

  const [folderError, setFolderError] = useState('');
  const [newSubfolderParent, setNewSubfolderParent] = useState<string | null>(null);
  const [newSubfolderName, setNewSubfolderName] = useState('');
  const [newSubfolderError, setNewSubfolderError] = useState('');
  const [creatingSubfolder, setCreatingSubfolder] = useState(false);

  const [scanningFolders, setScanningFolders] = useState(false);
  const [showHiddenFolders, setShowHiddenFolders] = useState(false);
  const [openFolderMenu, setOpenFolderMenu] = useState<string | null>(null);

  useEffect(() => {
    setCollapsedFolders(previous => {
      const ids = new Set(folders.map(folder => folder.id));
      const next = new Set([...previous].filter(id => ids.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [folders]);
  useEffect(() => { localStorage.setItem('image-collector-collapsed-folders', JSON.stringify([...collapsedFolders])); }, [collapsedFolders]);
  useEffect(() => {
    if (!openFolderMenu) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      const owner = event.target instanceof Element ? event.target.closest('[data-folder-menu-id]') : null;
      if (owner?.getAttribute('data-folder-menu-id') !== openFolderMenu) setOpenFolderMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenFolderMenu(null);
    };

    window.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutsideClick);

    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [openFolderMenu]);

  const refreshFolderTree = async (automatic = false) => {
    if (scanningFolders) return;
    setScanningFolders(true);
    const errors: string[] = [];
    try {
      const current = await loadFolders();
      for (const root of await loadRoots()) {
        try {
          if (automatic && await root.handle.queryPermission({ mode: 'read' }) !== 'granted') continue;

          const updated = await scanFolderTree(root, current);
          for (const folder of updated) await saveFolder(folder);
          current.splice(0, current.length, ...current.filter(folder => folder.rootId !== root.id), ...updated);
        } catch (error) { errors.push(`${root.name}: ${String(error)}`); }
      }
      await refresh();
      if (!automatic) setNotice(errors.length ? `Could not refresh ${errors.join('; ')}` : 'Folders refreshed');
    } finally { setScanningFolders(false); }
  };

  useEffect(() => { void refreshFolderTree(true); }, []);

  const addRoot = async () => {
    setFolderError('');
    if (typeof window.showDirectoryPicker !== 'function') {
      setFolderError('Folder access is disabled. In Brave, enable brave://flags/#file-system-access-api, relaunch, then reload this tab.');
      return;
    }
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      const root: RootRecord = { id: crypto.randomUUID(), name: handle.name, handle };
      const folder: FolderRecord = { id: crypto.randomUUID(), name: handle.name, rootId: root.id, path: [], order: folders.length };

      await put('roots', root); await saveFolder(folder);
      setNotice('');
      try { for (const discovered of await scanFolderTree(root, [...folders, folder])) await saveFolder(discovered); }
      catch (error) { setFolderError(`Folder added, but its subfolders could not be read: ${String(error)}`); }
      await refresh();
    } catch (error) { if ((error as DOMException).name !== 'AbortError') setFolderError(`Could not add folder: ${String(error)}`); }
  };

  const addSubfolder = async (parent: FolderRecord) => {
    const name = newSubfolderName.trim();
    if (!name || name === '.' || name === '..' || /[<>:"/\\|?*]/.test(name) || name.endsWith('.')) { setNewSubfolderError('Enter a valid folder name'); return; }

    const root = roots.find(item => item.id === parent.rootId);
    if (!root) { setNewSubfolderError('Source folder is unavailable'); return; }
    const path = [...parent.path, name];
    if (folders.some(folder => folder.rootId === root.id && folder.path.length === path.length && folder.path.every((segment, index) => segment.toLowerCase() === path[index].toLowerCase()) && folder.available !== false)) { setNewSubfolderError('That subfolder already exists'); return; }

    setCreatingSubfolder(true); setNewSubfolderError('');
    try {
      if (await root.handle.queryPermission({ mode: 'readwrite' }) !== 'granted' && await root.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Folder permission was denied');

      let directory = root.handle;
      for (const segment of parent.path) directory = await directory.getDirectoryHandle(segment);
      await directory.getDirectoryHandle(name, { create: true });

      const existing = folders.find(folder => folder.rootId === root.id && folder.path.length === path.length && folder.path.every((segment, index) => segment.toLowerCase() === path[index].toLowerCase()));
      await saveFolder(existing ? { ...existing, hidden: false, available: true } : { id: crypto.randomUUID(), name, rootId: root.id, path, order: folders.length } satisfies FolderRecord);
      for (const discovered of await scanFolderTree(root, await loadFolders())) await saveFolder(discovered);

      setNewSubfolderParent(null); setNewSubfolderName(''); await refresh();
    } catch (error) { setNewSubfolderError(`Could not add subfolder: ${String(error)}`); }
    finally { setCreatingSubfolder(false); }
  };

  const setFolderHidden = async (folder: FolderRecord, hidden: boolean) => {
    try { await saveFolder({ ...folder, hidden }); setOpenFolderMenu(null); await refresh(); }
    catch (error) { setNotice(`Could not update ${folder.name}: ${String(error)}`); }
  };

  const confirmHideFolder = (folder: FolderRecord) => setConfirmation({ title: `Hide ${folder.name}?`, message: 'The folder and its files stay on disk. You can restore it from Hidden folders.', confirmLabel: 'Hide folder', action: () => setFolderHidden(folder, true) });
  const restoreAllFolders = async () => {
    try {
      await Promise.all(folders.filter(folder => folder.hidden).map(folder => saveFolder({ ...folder, hidden: false })));
      await refresh();
      setNotice('All folders restored');
    } catch (error) { setNotice(`Could not restore folders: ${String(error)}`); }
  };

  const setFolderColor = async (folder: FolderRecord, color: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    try { await saveFolder({ ...folder, color }); await refresh(); }
    catch (error) { setNotice(`Could not change folder color: ${String(error)}`); }
  };

  const setDefault = async (id: string) => {
    try {
      await setDefaultFolder(id);
      setOpenFolderMenu(null);
      await refresh();
    } catch (error) {
      setNotice(`Could not change the default folder: ${String(error)}`);
    }
  };

  const moveFolder = async (folder: FolderRecord, delta: number) => {
    const siblings = folders.filter(item => item.rootId === folder.rootId && item.path.length === folder.path.length && item.path.slice(0, -1).every((segment, index) => segment === folder.path[index]));
    const index = siblings.findIndex(item => item.id === folder.id);
    const other = siblings[index + delta]; if (!other) return;

    await saveFolder({ ...folder, order: other.order }); await saveFolder({ ...other, order: folder.order }); await refresh();
  };

  const removeRoot = async (root: RootRecord) => {
    try {
      for (const folder of folders.filter(item => item.rootId === root.id)) await remove('folders', folder.id);
      await remove('roots', root.id); await refresh();
      setNotice(`${root.name} was removed from the workspace. Files on disk are unchanged.`);
    } catch (error) { setNotice(`Could not remove ${root.name}: ${String(error)}`); await refresh(); }
  };

  const confirmRemoveRoot = (root: RootRecord) => setConfirmation({ title: `Remove ${root.name} from the workspace?`, message: 'Files on disk stay unchanged. Images assigned to this folder will need a new destination before downloading.', confirmLabel: 'Remove folder', action: () => removeRoot(root) });

  const toggleFolderCollapse = (id: string) => setCollapsedFolders(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const folderRow = (folder: FolderRecord) => {
    if (folder.hidden || folder.available === false) return null;

    const defaultId = folders.find(item => item.isDefault)?.id;
    const count = images.filter(image => (image.folderId || defaultId) === folder.id).length;

    const siblings = folders.filter(item => item.rootId === folder.rootId && item.path.length === folder.path.length && item.path.slice(0, -1).every((segment, index) => segment === folder.path[index]));
    const index = siblings.findIndex(item => item.id === folder.id);
    const root = roots.find(item => item.id === folder.rootId);
    const children = folders.filter(item => item.rootId === folder.rootId && item.path.length === folder.path.length + 1 && folder.path.every((segment, index) => item.path[index] === segment) && !item.hidden && item.available !== false).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    const expanded = !collapsedFolders.has(folder.id);
    const highlightDropFolder = (event: React.DragEvent<HTMLDivElement>) => {
      if (!event.dataTransfer.types.includes(CARD_DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDropFolderId(folder.id);
    };

    return <div key={folder.id} className={`folder-entry${folder.path.length ? ' subfolder' : ''}${recentFolderId === folder.id ? ' just-assigned' : ''}`}>
      <div className="folder-row">
      <div className={dropFolderId === folder.id ? 'folder drop-target' : 'folder'} style={{ '--folder-accent': destinationColor(folder) } as React.CSSProperties}
        onDragEnter={highlightDropFolder} onDragOver={highlightDropFolder}
        onDragLeave={event => {
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
          setDropFolderId(current => current === folder.id ? null : current);
        }}
        onDrop={event => {
          setDropFolderId(null);
          if (!event.dataTransfer.types.includes(CARD_DRAG_TYPE)) return;
          event.preventDefault();
          const ids = droppedCardIds(event.dataTransfer.getData(CARD_DRAG_TYPE), event.dataTransfer.getData('text/plain'));
          if (ids.length) void assign(folder.id, ids);
        }}>
        {children.length > 0 && <button className="folder-collapse" type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${folder.name}`} aria-expanded={expanded} aria-controls={`folder-children-${folder.id}`} title={`${expanded ? 'Collapse' : 'Expand'} subfolders`} onClick={() => toggleFolderCollapse(folder.id)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>}
        <button className={`folder-target${!folder.isDefault && count === 0 ? ' empty-folder' : ''}${children.length ? ' has-children' : ''}`} onClick={() => void assign(folder.id)} title={selectedCount ? `Move ${selectedCount} selected images to ${destinationLabel(folder, roots)}` : `Select images to move to ${destinationLabel(folder, roots)}`}>
          <span className="folder-name" title={destinationLabel(folder, roots)}>{folder.name}</span><span className="folder-meta" aria-hidden={!folder.isDefault && count === 0}>{folder.isDefault && 'Default'}{folder.isDefault && count > 0 && ' · '}{count > 0 ? `${count} image${count === 1 ? '' : 's'}` : !folder.isDefault ? '\u00a0' : null}</span>
        </button>
        <button className="folder-options-button" data-folder-menu-id={folder.id} aria-label={openFolderMenu === folder.id ? `Close options for ${folder.name}` : `Options for ${folder.name}`} aria-expanded={openFolderMenu === folder.id} onClick={() => setOpenFolderMenu(openFolderMenu === folder.id ? null : folder.id)}>{openFolderMenu === folder.id ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg> : '⋯'}</button>
      </div>
      </div>
      {openFolderMenu === folder.id && <div className="folder-menu" data-folder-menu-id={folder.id}>
        {!folder.isDefault && <button onClick={() => void setDefault(folder.id)}>Set as default</button>}
        <button onClick={() => { setNewSubfolderParent(folder.id); setNewSubfolderName(''); setNewSubfolderError(''); setOpenFolderMenu(null); }}>Create subfolder</button>
        <div className="folder-color-control"><span>Folder color</span><div>{folderColors.map(color => <button key={color} className={destinationColor(folder) === color ? 'active' : ''} style={{ background: color }} aria-label={`Set color ${color}`} title={color} onClick={() => void setFolderColor(folder, color)}/>)}<label title="Choose a custom color">Custom <input type="color" value={destinationColor(folder)} onChange={event => void setFolderColor(folder, event.target.value)}/></label></div></div>
        {folder.path.length > 0 && <><button disabled={index <= 0} onClick={() => void moveFolder(folder, -1)}>Move up</button><button disabled={index >= siblings.length - 1} onClick={() => void moveFolder(folder, 1)}>Move down</button></>}
        <button onClick={() => confirmHideFolder(folder)}>Hide from sidebar</button>
        {folder.path.length === 0 && root && <button className="folder-menu-remove" disabled={running} onClick={() => confirmRemoveRoot(root)}>Remove source folder</button>}
      </div>}
      {newSubfolderParent === folder.id && <form className="subfolder-form" onSubmit={event => { event.preventDefault(); void addSubfolder(folder); }}>
        <label htmlFor={`subfolder-${folder.id}`}>New folder inside {folder.name}</label>
        <input id={`subfolder-${folder.id}`} autoFocus value={newSubfolderName} onChange={event => setNewSubfolderName(event.target.value)} placeholder="Folder name" disabled={creatingSubfolder}/>
        {newSubfolderError && <p className="subfolder-error" role="alert">{newSubfolderError}</p>}
        <div className="subfolder-actions"><button type="submit" disabled={creatingSubfolder}>Create</button><button type="button" onClick={() => setNewSubfolderParent(null)} disabled={creatingSubfolder}>Cancel</button></div>
      </form>}
      {children.length > 0 && <div className="folder-branch" id={`folder-children-${folder.id}`} hidden={!expanded}>{children.map(folderRow)}</div>}
    </div>;
  };

  return <aside>
      <div className="sidebar-title"><h2>Save to</h2><div className="sidebar-actions"><button className={`sidebar-refresh${scanningFolders ? ' is-refreshing' : ''}`} type="button" aria-label={scanningFolders ? 'Refreshing folders' : 'Refresh folders'} title="Refresh folders" disabled={scanningFolders || !roots.length} onClick={() => void refreshFolderTree()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.36-6.36L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.36 6.36L3 16M8 16H3v5"/></svg></button><button onClick={() => void addRoot()}>+ Add folder</button></div></div>
      {folderError && <p className="folder-error" role="alert">{folderError}</p>}
      <p className="muted sidebar-help">{selectedCount ? `${selectedCount} selected. Click a folder to assign them.` : 'Select images, then click a folder. You can also drag a card onto one.'}</p>
      {roots.map(root => <section className="root" key={root.id}>
        {folders.filter(folder => folder.rootId === root.id && folder.path.length === 0).map(folderRow)}
      </section>)}
      {folders.some(folder => folder.hidden && folder.available !== false) && <div className="hidden-folders"><button className="hidden-folders-toggle" aria-expanded={showHiddenFolders} onClick={() => setShowHiddenFolders(!showHiddenFolders)}>{showHiddenFolders ? 'Hide hidden folders' : `Hidden folders (${folders.filter(folder => folder.hidden && folder.available !== false).length})`}</button>{showHiddenFolders && <><div className="hidden-folders-actions"><button onClick={() => void restoreAllFolders()}>Restore all</button></div><div className="hidden-folders-list">{folders.filter(folder => folder.hidden && folder.available !== false).map(folder => <div key={folder.id}><span title={destinationLabel(folder, roots)}>{destinationLabel(folder, roots)}</span><button onClick={() => void setFolderHidden(folder, false)}>Restore</button></div>)}</div></>}</div>}
      {!roots.length && <div className="empty-small">Add a folder to start sorting</div>}
  </aside>;
}
