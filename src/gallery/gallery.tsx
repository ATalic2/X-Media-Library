import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { addImages, folders as loadFolders, get, getGif, hasGif, history as loadHistory, images as loadImages, pruneGifCache, put, putGif, removeImagesFromCollection, roots as loadRoots, updateHistoryAndClearGif } from '../shared/db';
import { downloadBatch, uniqueFilename, type Progress } from './download';
import { convertMp4ToGif } from './gif';
import { FolderSidebar, type Confirmation } from './FolderSidebar';
import { destinationColor, destinationLabel } from './folderPresentation';
import { CARD_DRAG_TYPE, draggedCardIds, setCardDragPreview } from './cardDrag';
import type { FolderRecord, HistoryRecord, ImageRecord, RootRecord } from '../shared/types';
import { LibraryFilters, libraryDateBounds, matchesLibraryItem, type MediaFilter } from './LibraryFilters';
import { Pagination, pageForIndex, useGalleryPage } from './Pagination';
import { planDownload } from './downloadPlan';
import './style.css';

const emptyFolders: FolderRecord[] = [];

function historyLocation(item: HistoryRecord, folders: FolderRecord[], roots: RootRecord[]) {
  if (item.rootName) return [item.rootName, ...(item.folderPath || [])].join(' / ');

  const folder = folders.find(candidate => candidate.id === item.folderId) || folders.find(candidate => candidate.name === item.folderName);
  return folder ? destinationLabel(folder, roots) : item.folderName;
}
function historyDestinationColor(item: HistoryRecord, folders: FolderRecord[]) {
  const folder = folders.find(candidate => candidate.id === item.folderId) || folders.find(candidate => candidate.name === item.folderName);
  return folder ? destinationColor(folder) : '#8799a3';
}

function Thumbnail({ image, gifReady = false, playGifSource = false }: { image: Pick<ImageRecord, 'mediaId' | 'author' | 'previewUrl' | 'originalUrl' | 'mediaType'>; gifReady?: boolean; playGifSource?: boolean }) {
  const [gifUrl, setGifUrl] = useState('');
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(entries => setVisible(entries[0].isIntersecting), { rootMargin: '200px' });
    observer.observe(node);

    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!gifReady || !visible || image.mediaType !== 'gif') { setGifUrl(''); return; }

    let active = true;
    let objectUrl = '';
    void getGif(image.mediaId).then(blob => { if (active && blob) { objectUrl = URL.createObjectURL(blob); setGifUrl(objectUrl); } });

    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [gifReady, visible, image.mediaId, image.mediaType]);

  return <div ref={ref} className="thumb">{gifReady && gifUrl ? <img src={gifUrl} loading="lazy" alt={`GIF by ${image.author}`}/> : image.mediaType === 'gif' && playGifSource && visible ? <video src={image.originalUrl} poster={image.previewUrl || undefined} preload="metadata" autoPlay loop muted playsInline/> : image.previewUrl ? <img src={image.previewUrl} loading="lazy" alt={`Media by ${image.author}`}/> : visible && image.mediaType === 'video' ? <video src={image.originalUrl} preload="metadata" muted/> : null}{image.mediaType && image.mediaType !== 'image' && <span className="media-type">{image.mediaType === 'gif' ? 'GIF' : 'Video'}</span>}</div>;
}

function HistoryGallery({ items, emptyMessage, folders, roots, selected, onToggle, onRemove, onOpenSaved, onConvertLegacy, legacyProgress }: { items: HistoryRecord[]; emptyMessage: string; folders: FolderRecord[]; roots: RootRecord[]; selected: ReadonlySet<string>; onToggle: (item: HistoryRecord) => void; onRemove: (item: HistoryRecord) => void; onOpenSaved: (item: HistoryRecord) => void; onConvertLegacy: (item: HistoryRecord) => void; legacyProgress: Record<string, number> }) {
  return <div className={`history-grid${items.length ? '' : ' empty-grid'}`}>
    {items.map(item => <article className={`history-card${selected.has(item.mediaId) ? ' selected' : ''}`} key={item.mediaId} onClick={event => { if ((event.target as Element).closest('button, a, input, label')) return; onToggle(item); }}>
      <div className="history-thumb"><Thumbnail image={item}/></div>
      <div className="history-details">
        <label className="history-select"><input type="checkbox" checked={selected.has(item.mediaId)} onChange={() => onToggle(item)}/><strong title={item.filename}>{item.filename}</strong></label>
        <div className="history-meta-row"><span>{new Date(item.downloadedAt).toLocaleString()}</span><div className="history-actions"><button className="location-link" onClick={() => onOpenSaved(item)}>View</button><a href={item.postUrl} target="_blank" rel="noreferrer">Post ↗</a></div></div>
        {item.mediaType === 'gif' && item.filename.toLowerCase().endsWith('.mp4') && <button className="location-link" disabled={legacyProgress[item.mediaId] !== undefined} onClick={() => onConvertLegacy(item)}>{legacyProgress[item.mediaId] === undefined ? 'Convert saved MP4 to GIF' : `Making GIF · ${legacyProgress[item.mediaId]}%`}</button>}
      </div>
      <div className="card-footer history-footer"><span className="destination-badge" style={{ '--folder-accent': historyDestinationColor(item, folders) } as React.CSSProperties}><span className="destination-dot"/><span className="destination-text" title={`Saved in ${historyLocation(item, folders, roots)}`}>{historyLocation(item, folders, roots)}</span></span><button onClick={() => onRemove(item)}>Remove</button></div>
    </article>)}
    {!items.length && <p className="empty">{emptyMessage}</p>}
  </div>;
}

function CloseIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18"/></svg>; }
function ChevronIcon({ direction }: { direction: 'left' | 'right' }) { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={direction === 'left' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'}/></svg>; }
function PreviewNavigation({ index, length, onNavigate }: { index: number; length: number; onNavigate: (direction: -1 | 1) => void }) {
  return <><button className="preview-nav previous" type="button" aria-label="Previous item" title="Previous (Left arrow)" disabled={index <= 0} onClick={() => onNavigate(-1)}><ChevronIcon direction="left"/></button><button className="preview-nav next" type="button" aria-label="Next item" title="Next (Right arrow)" disabled={index < 0 || index >= length - 1} onClick={() => onNavigate(1)}><ChevronIcon direction="right"/></button></>;
}

type GifProgress = { status: 'queued' | 'converting' | 'ready' | 'error'; percent: number; error?: string };
function useGifConversions(images: ImageRecord[]) {
  const [progress, setProgress] = useState<Record<string, GifProgress>>({});
  const queue = useRef<ImageRecord[]>([]);
  const queued = useRef(new Set<string>());
  const running = useRef(false);
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; active.current?.abort(); }, []);
  const runQueue = async () => {
    if (running.current) return;
    running.current = true;
    try {
      while (mounted.current && queue.current.length) {
        const item = queue.current.shift()!;
        const existing = await get<ImageRecord>('images', item.mediaId);
        if (!existing) continue;
        try {
          if (!(await hasGif(item.mediaId))) {
            const controller = new AbortController(); active.current = controller;
            setProgress(previous => ({ ...previous, [item.mediaId]: { status: 'converting', percent: 0 } }));

            const blob = await convertMp4ToGif(item.originalUrl, controller.signal, percent => {
              if (mounted.current) setProgress(previous => previous[item.mediaId]?.percent === percent ? previous : { ...previous, [item.mediaId]: { status: 'converting', percent } });
            });

            if (!mounted.current || !(await get<ImageRecord>('images', item.mediaId))) continue;
            await putGif(item.mediaId, blob);
          }
          if (mounted.current) setProgress(previous => ({ ...previous, [item.mediaId]: { status: 'ready', percent: 100 } }));
        } catch (error) {
          if (mounted.current) setProgress(previous => ({ ...previous, [item.mediaId]: { status: 'error', percent: 0, error: String(error) } }));
        } finally { active.current = null; }
      }
    } finally { running.current = false; }
  };

  useEffect(() => {
    const current = new Set(images.map(item => item.mediaId));
    for (const id of queued.current) if (!current.has(id)) queued.current.delete(id);
    setProgress(previous => {
      const ids = Object.keys(previous);
      return ids.every(id => current.has(id)) ? previous : Object.fromEntries(ids.filter(id => current.has(id)).map(id => [id, previous[id]]));
    });

    for (const item of images) {
      if (item.mediaType !== 'gif' || queued.current.has(item.mediaId)) continue;
      queued.current.add(item.mediaId);
      queue.current.push(item);
      setProgress(previous => ({ ...previous, [item.mediaId]: { status: 'queued', percent: 0 } }));
    }
    void runQueue();
  }, [images]);
  const retry = (item: ImageRecord) => {
    queued.current.add(item.mediaId);
    queue.current.push(item);
    setProgress(previous => ({ ...previous, [item.mediaId]: { status: 'queued', percent: 0 } }));
    void runQueue();
  };

  return { progress, retry };
}

function keepVisibleSelection(previous: Set<string>, items: { mediaId: string }[]) {
  if (!previous.size) return previous;

  const visible = new Set(items.map(item => item.mediaId));
  const next = new Set([...previous].filter(id => visible.has(id)));
  return next.size === previous.size ? previous : next;
}

function App() {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = Number(localStorage.getItem('image-collector-sidebar-width'));
    return Number.isFinite(saved) && saved >= 310 ? Math.round(saved) : 310;
  });

  const [images, setImages] = useState<ImageRecord[]>([]);
  const { progress: gifProgress, retry: retryGif } = useGifConversions(images);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [loadedFolders, setFolders] = useState<FolderRecord[]>();
  const folders = loadedFolders ?? emptyFolders;
  const [roots, setRoots] = useState<RootRecord[]>([]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectedHistory, setSelectedHistory] = useState<Set<string>>(new Set());
  const [view, setView] = useState<'pending' | 'history'>('pending');
  const [showFailed, setShowFailed] = useState(true);
  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [mediaType, setMediaType] = useState<MediaFilter>('all');

  const [preview, setPreview] = useState<ImageRecord | null>(null);
  const [previewGifUrl, setPreviewGifUrl] = useState('');
  const [savedPreview, setSavedPreview] = useState<{ url: string; filename: string; mediaId: string } | null>(null);
  const [legacyProgress, setLegacyProgress] = useState<Record<string, number>>({});

  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [running, setRunning] = useState(false);
  const [recentAssignment, setRecentAssignment] = useState<Set<string>>(new Set());
  const [recentFolderId, setRecentFolderId] = useState<string | null>(null);
  const [lastRemoved, setLastRemoved] = useState<ImageRecord[]>([]);
  const [lastRemovedHistory, setLastRemovedHistory] = useState<HistoryRecord[]>([]);
  const [confirmation, setConfirmation] = useState<Confirmation | 'download' | null>(null);
  const [confirming, setConfirming] = useState(false);

  const controller = useRef<AbortController | null>(null);
  const assignmentTimer = useRef<number | null>(null);
  const undoTimer = useRef<number | null>(null);
  const historyUndoTimer = useRef<number | null>(null);
  const savedPreviewUrl = useRef<string | null>(null);
  const savedPreviewRequest = useRef(0);
  const clampSidebarWidth = (width: number) => Math.min(Math.max(310, Math.round(width)), Math.max(310, window.innerWidth - 360));

  useEffect(() => { localStorage.setItem('image-collector-sidebar-width', String(sidebarWidth)); }, [sidebarWidth]);
  useEffect(() => {
    const onResize = () => setSidebarWidth(width => clampSidebarWidth(width));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const refresh = async () => {
    const [i, h, f, r] = await Promise.all([loadImages(), loadHistory(), loadFolders(), loadRoots()]);
    setImages(i); setHistory(h); setFolders(f.sort((a, b) => a.order - b.order)); setRoots(r);
    return i;
  };

  useEffect(() => {
    void pruneGifCache().catch(() => 0).then(() => refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      if (assignmentTimer.current !== null) clearTimeout(assignmentTimer.current);
      if (undoTimer.current !== null) clearTimeout(undoTimer.current);
      if (historyUndoTimer.current !== null) clearTimeout(historyUndoTimer.current);
      if (savedPreviewUrl.current) URL.revokeObjectURL(savedPreviewUrl.current);
    };
  }, []);

  const search = query.trim().toLowerCase();
  const { start, end } = useMemo(() => libraryDateBounds(dateRange), [dateRange]);
  const filtering = Boolean(search || dateRange.from || dateRange.to) || mediaType !== 'all';
  const defaultFolder = folders.find(folder => folder.isDefault);
  const pending = useMemo(() => images.filter(item => {
    if (!showFailed && item.status === 'failed') return false;
    if (item.collectedAt < start || item.collectedAt > end) return false;

    return matchesLibraryItem(item, search, mediaType, () => {
      const folder = item.folderId ? folders.find(folder => folder.id === item.folderId) : defaultFolder;
      return folder ? destinationLabel(folder, roots) : '';
    });
  }).sort((a, b) => b.collectedAt - a.collectedAt), [images, search, mediaType, folders, roots, defaultFolder, showFailed, start, end]);

  const visibleHistory = useMemo(() => history.filter(item => !item.hidden)
    .sort((a, b) => b.downloadedAt - a.downloadedAt), [history]);
  const historyItems = useMemo(() => visibleHistory.filter(item =>
    item.downloadedAt >= start && item.downloadedAt <= end &&
    matchesLibraryItem(item, search, mediaType, () => historyLocation(item, folders, roots))
  ), [visibleHistory, search, mediaType, folders, roots, start, end]);

  useEffect(() => { setSelected(previous => keepVisibleSelection(previous, pending)); }, [pending]);
  useEffect(() => { setSelectedHistory(previous => keepVisibleSelection(previous, historyItems)); }, [historyItems]);

  const collectionPage = useGalleryPage(pending);
  const savedPage = useGalleryPage(historyItems);
  const activePage = view === 'pending' ? collectionPage : savedPage;
  const content = useRef<HTMLElement>(null);
  const { setPage: setCollectionPage } = collectionPage;
  const { setPage: setSavedPage } = savedPage;

  useEffect(() => {
    setCollectionPage(1);
    setSavedPage(1);
  }, [search, start, end, mediaType, setCollectionPage, setSavedPage]);

  useEffect(() => {
    setCollectionPage(1);
  }, [showFailed, setCollectionPage]);

  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [activePage.page, view]);

  const batch = useMemo(() => planDownload(pending, collectionPage.rows, folders,
    id => gifProgress[id]?.status === 'ready'), [pending, collectionPage.rows, folders, gifProgress]);

  useEffect(() => {
    setPreviewGifUrl('');
    if (preview?.mediaType !== 'gif' || gifProgress[preview.mediaId]?.status !== 'ready') return;

    let current = true;
    let objectUrl = '';
    void getGif(preview.mediaId).then(blob => { if (current && blob) { objectUrl = URL.createObjectURL(blob); setPreviewGifUrl(objectUrl); } });
    return () => { current = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [preview?.mediaId, preview?.mediaType, preview && gifProgress[preview.mediaId]?.status]);

  const assign = async (folderId: string, explicitIds?: string[]) => {
    const ids = [...new Set(explicitIds || (selected.size ? [...selected] : preview ? [preview.mediaId] : []))].filter(id => images.some(image => image.mediaId === id));
    const folder = folders.find(item => item.id === folderId);
    if (!ids.length) { setNotice('Select images first'); return; }
    if (!folder) { setNotice('That folder is no longer available'); return; }

    try {
      await Promise.all(images.filter(item => ids.includes(item.mediaId)).map(item => put('images', { ...item, folderId })));

      setSelected(previous => new Set([...previous].filter(id => !ids.includes(id)))); setRecentAssignment(new Set(ids)); setRecentFolderId(folderId);
      if (assignmentTimer.current !== null) clearTimeout(assignmentTimer.current);
      assignmentTimer.current = window.setTimeout(() => { setRecentAssignment(new Set()); setRecentFolderId(null); }, 2200);
      setNotice(`Moved ${ids.length} image${ids.length === 1 ? '' : 's'} to ${destinationLabel(folder, roots)}`);
      await refresh();
    } catch (error) { setNotice(`Could not assign images: ${String(error)}`); }
  };

  const removeImages = async (ids: string[]) => {
    if (running) return;
    const records = images.filter(image => ids.includes(image.mediaId));
    if (!records.length) return;

    try {
      await removeImagesFromCollection(records.map(image => image.mediaId));

      setSelected(previous => new Set([...previous].filter(id => !ids.includes(id))));
      setLastRemoved(previous => [...previous, ...records]);
      if (undoTimer.current !== null) clearTimeout(undoTimer.current);
      undoTimer.current = window.setTimeout(() => setLastRemoved([]), 10000);
      setNotice(`Removed ${records.length} image${records.length === 1 ? '' : 's'} from the collection`);
      await refresh();
    } catch (error) { setNotice(`Could not remove images: ${String(error)}`); await refresh(); }
  };

  const confirmRemoveImages = (ids: string[]) => {
    const count = images.filter(image => ids.includes(image.mediaId)).length;
    if (!count) return;
    setConfirmation({ title: `Remove ${count} image${count === 1 ? '' : 's'} from Collection?`, message: 'This removes them from the collection. Originals on X are unchanged.', confirmLabel: 'Remove', action: () => removeImages(ids) });
  };

  const undoRemove = async () => {
    if (!lastRemoved.length) return;

    try {
      const restored = await addImages(lastRemoved);
      setLastRemoved([]);
      if (undoTimer.current !== null) clearTimeout(undoTimer.current);
      setNotice(`Restored ${restored.added} image${restored.added === 1 ? '' : 's'}`);
      await refresh();
    } catch (error) { setNotice(`Could not restore images: ${String(error)}`); }
  };

  const toggleHistorySelection = (item: HistoryRecord) => setSelectedHistory(previous => {
    const next = new Set(previous);
    if (next.has(item.mediaId)) next.delete(item.mediaId); else next.add(item.mediaId);
    return next;
  });

  const removeFromHistory = async (ids: string[]) => {
    const records = historyItems.filter(item => ids.includes(item.mediaId));
    if (!records.length) return;

    try {
      await Promise.all(records.map(item => put('history', { ...item, hidden: true })));

      setSelectedHistory(previous => new Set([...previous].filter(id => !ids.includes(id))));
      setLastRemovedHistory(previous => [...previous, ...records]);
      if (historyUndoTimer.current !== null) clearTimeout(historyUndoTimer.current);
      historyUndoTimer.current = window.setTimeout(() => setLastRemovedHistory([]), 10000);
      setNotice(`Removed ${records.length} item${records.length === 1 ? '' : 's'} from history. Saved files are unchanged.`);
      await refresh();
    } catch (error) { setNotice(`Could not remove history items: ${String(error)}`); await refresh(); }
  };

  const confirmRemoveFromHistory = (ids: string[]) => {
    const count = historyItems.filter(item => ids.includes(item.mediaId)).length;
    if (!count) return;
    setConfirmation({ title: `Remove ${count} item${count === 1 ? '' : 's'} from History?`, message: 'Saved files stay on disk. These items will still count as downloaded when you scan X.', confirmLabel: 'Remove', action: () => removeFromHistory(ids) });
  };

  const undoHistoryRemoval = async () => {
    if (!lastRemovedHistory.length) return;

    try {
      await Promise.all(lastRemovedHistory.map(item => put('history', { ...item, hidden: false })));
      setLastRemovedHistory([]);
      if (historyUndoTimer.current !== null) clearTimeout(historyUndoTimer.current);
      setNotice('History items restored');
      await refresh();
    } catch (error) { setNotice(`Could not restore history items: ${String(error)}`); }
  };

  const reviewDownload = () => {
    if (running || !batch.items.length) return;
    if (!roots.length) {
      setNotice('Select a folder before downloading. Click + Add folder under Save to.');
      return;
    }

    setConfirmation('download');
  };

  const download = async () => {
    if (controller.current || !batch.items.length) return;
    const abort = new AbortController(); controller.current = abort; setRunning(true); setNotice('');
    try {
      const result = await downloadBatch(batch.items, folders, roots, abort.signal, setProgress);
      setNotice(abort.signal.aborted ? `Stopped: ${result.done} saved` : `Done: ${result.done} saved, ${result.failed} failed`);
    } catch (error) { setNotice(String(error)); }
    finally {
      setRunning(false); controller.current = null;
      const remaining = new Set((await refresh()).map(item => item.mediaId));
      setPreview(previous => previous && !remaining.has(previous.mediaId) ? null : previous);
    }
  };

  const closeSavedPreview = () => { savedPreviewRequest.current++; if (savedPreviewUrl.current) URL.revokeObjectURL(savedPreviewUrl.current); savedPreviewUrl.current = null; setSavedPreview(null); };
  const openSavedCopy = async (item: HistoryRecord) => {
    const request = ++savedPreviewRequest.current;

    const folder = folders.find(candidate => candidate.id === item.folderId) || folders.find(candidate => candidate.name === item.folderName);
    const root = roots.find(candidate => candidate.id === (item.rootId || folder?.rootId));
    if (!root) { setNotice(`Reconnect ${historyLocation(item, folders, roots)} to view this file`); return; }

    try {
      if (await root.handle.queryPermission({ mode: 'read' }) !== 'granted' && await root.handle.requestPermission({ mode: 'read' }) !== 'granted') throw new Error('Folder permission was denied');
      let handle = root.handle;
      for (const segment of item.folderPath || folder?.path || []) handle = await handle.getDirectoryHandle(segment);
      const file = await (await handle.getFileHandle(item.filename)).getFile();
      if (request !== savedPreviewRequest.current) return;

      closeSavedPreview();
      const url = URL.createObjectURL(file); savedPreviewUrl.current = url;
      const index = historyItems.findIndex(record => record.mediaId === item.mediaId);
      if (index >= 0) savedPage.setPage(pageForIndex(index));
      setPreview(null); setSavedPreview({ url, filename: item.filename, mediaId: item.mediaId });
    } catch (error) { setNotice(`Could not open ${item.filename}: ${String(error)}`); }
  };

  const convertLegacyHistory = async (item: HistoryRecord) => {
    if (legacyProgress[item.mediaId] !== undefined) return;
    const folder = folders.find(candidate => candidate.id === item.folderId);
    const root = roots.find(candidate => candidate.id === (item.rootId || folder?.rootId));
    if (!root) { setNotice(`Reconnect ${historyLocation(item, folders, roots)} to save the GIF`); return; }
    setLegacyProgress(previous => ({ ...previous, [item.mediaId]: 0 }));
    try {
      if (await root.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Folder permission was denied');
      let directory = root.handle;
      for (const segment of item.folderPath || folder?.path || []) directory = await directory.getDirectoryHandle(segment);
      let blob = await getGif(item.mediaId);
      if (!blob) {
        blob = await convertMp4ToGif(item.originalUrl, new AbortController().signal, percent => setLegacyProgress(previous => ({ ...previous, [item.mediaId]: percent })));
        await putGif(item.mediaId, blob);
      }
      const filename = await uniqueFilename(directory, item.filename.replace(/\.mp4$/i, '.gif'));
      const file = await directory.getFileHandle(filename, { create: true });
      try {
        const writer = await file.createWritable();
        try { await writer.write(blob); await writer.close(); }
        catch (error) { await writer.abort(); throw error; }
        await updateHistoryAndClearGif({ ...item, filename, format: 'gif' } satisfies HistoryRecord);
      } catch (error) { await directory.removeEntry(filename).catch(() => undefined); throw error; }
      setNotice(`Saved ${filename}. The old MP4 is still in the folder.`);
      await refresh();
    } catch (error) { setNotice(`Could not convert ${item.filename}: ${String(error)}`); }
    finally { setLegacyProgress(previous => { const next = { ...previous }; delete next[item.mediaId]; return next; }); }
  };
  const previewIndex = preview ? pending.findIndex(item => item.mediaId === preview.mediaId) : -1;
  const savedPreviewIndex = savedPreview ? historyItems.findIndex(item => item.mediaId === savedPreview.mediaId) : -1;
  const navigationIndex = preview ? previewIndex : savedPreviewIndex;
  const navigationLength = preview ? pending.length : savedPreview ? historyItems.length : 0;
  const navigatePreview = (direction: -1 | 1) => {
    const next = navigationIndex + direction;
    if (navigationIndex < 0 || next < 0 || next >= navigationLength) return;
    if (preview) {
      collectionPage.setPage(pageForIndex(next));
      setPreview(pending[next]);
    }
    else if (savedPreview) void openSavedCopy(historyItems[next]);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { if (!confirming) setConfirmation(null); setPreview(null); closeSavedPreview(); return; }
      if (!preview && !savedPreview) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        navigatePreview(event.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const assignmentBadge = (image: ImageRecord) => {
    const folder = image.folderId ? folders.find(candidate => candidate.id === image.folderId) : folders.find(candidate => candidate.isDefault);
    const text = folder ? destinationLabel(folder, roots) : image.folderId ? 'Missing destination' : 'Choose a folder';

    return <span className={`destination-badge${image.folderId ? '' : ' uses-default'}`} title={folder && !image.folderId ? `Will use default folder: ${text}` : text} style={folder ? { '--folder-accent': destinationColor(folder) } as React.CSSProperties : undefined}><span className="destination-dot"/><span className="destination-text">{text}</span></span>;
  };

  const imageBorderStyle = (image: ImageRecord) => {
    if (!image.folderId) return undefined;
    const folder = folders.find(candidate => candidate.id === image.folderId);
    return { '--folder-accent': folder ? destinationColor(folder) : '#e97979' } as React.CSSProperties;
  };

  const toggleCardSelection = (mediaId: string) => setSelected(previous => {
    const next = new Set(previous);
    if (next.has(mediaId)) next.delete(mediaId); else next.add(mediaId);
    return next;
  });

  const reviewingDownload = confirmation === 'download';
  const dialog = reviewingDownload ? {
    title: `Download ${batch.label}?`,
    message: batch.message,
    confirmLabel: `Download ${batch.label}`
  } : confirmation;

  const acceptConfirmation = async () => {
    if (confirmation === 'download') {
      setConfirmation(null);
      await download();
    } else if (confirmation) {
      setConfirming(true);
      try { await confirmation.action(); }
      catch (error) { setNotice(`Could not complete that action: ${String(error)}`); }
      finally { setConfirming(false); setConfirmation(null); }
    }
  };

  return <div className="app">
    <header><h1>X Media Library</h1></header>
    <main style={{ '--sidebar-width': `${sidebarWidth}px` } as React.CSSProperties}>
      {loadedFolders ? <FolderSidebar
        folders={loadedFolders} roots={roots} images={images} selectedCount={selected.size}
        recentFolderId={recentFolderId} running={running} assign={assign} refresh={refresh}
        setNotice={setNotice} setConfirmation={setConfirmation}
      /> : <aside/>}
    <div className="sidebar-resizer" role="separator" aria-label="Resize folder sidebar" aria-orientation="vertical" aria-valuemin={310} aria-valuemax={Math.max(310, window.innerWidth - 360)} aria-valuenow={sidebarWidth} tabIndex={0} title="Drag to resize folders" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault(); }} onPointerMove={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; const left = event.currentTarget.parentElement?.getBoundingClientRect().left || 0; setSidebarWidth(clampSidebarWidth(event.clientX - left)); }} onPointerUp={event => event.currentTarget.releasePointerCapture(event.pointerId)} onPointerCancel={event => event.currentTarget.releasePointerCapture(event.pointerId)} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); setSidebarWidth(width => clampSidebarWidth(width + (event.key === 'ArrowRight' ? 20 : -20))); } else if (event.key === 'Home') { event.preventDefault(); setSidebarWidth(310); } }}/>
    <section className="content" ref={content}>
      <div className="toolbar"><div className="tabs"><button className={view === 'pending' ? 'active' : ''} onClick={() => setView('pending')}><span>Collection ({images.length})</span></button><button className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}><span>History ({visibleHistory.length})</span></button></div>
        <div className="toolbar-right">{view === 'pending' ? <><label><input type="checkbox" checked={showFailed} onChange={event => setShowFailed(event.target.checked)}/> Show failed</label><button onClick={() => setSelected(previous => new Set([...previous, ...collectionPage.rows.map(item => item.mediaId)]))}>Select page</button><button onClick={() => setSelected(new Set())}>Clear</button><button className="remove-selected" disabled={running || !selected.size} onClick={() => confirmRemoveImages([...selected])}>Remove selected</button><span>{selected.size} selected</span></> : <><button onClick={() => setSelectedHistory(previous => new Set([...previous, ...savedPage.rows.map(item => item.mediaId)]))}>Select page</button><button onClick={() => setSelectedHistory(new Set())}>Clear</button><button className="remove-selected" disabled={!selectedHistory.size} onClick={() => confirmRemoveFromHistory([...selectedHistory])}>Remove selected</button><span>{selectedHistory.size} selected</span></>}</div>
      </div>
      <LibraryFilters query={query} onQuery={setQuery} mediaType={mediaType} onMediaType={setMediaType}
        dateRange={dateRange} onDateRange={setDateRange}
        dateLabel={view === 'history' ? 'Date downloaded' : 'Date collected'}/>
      {view === 'pending' ? <div className={`grid${pending.length ? '' : ' empty-grid'}`}>
        {collectionPage.rows.map(image => <article key={image.mediaId} className={`card${image.folderId ? ' assigned-folder' : ''}${selected.has(image.mediaId) ? ' selected' : ''}${recentAssignment.has(image.mediaId) ? ' just-assigned' : ''}`} style={imageBorderStyle(image)} draggable onDragStart={event => {
          const ids = draggedCardIds(image.mediaId, selected);
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData(CARD_DRAG_TYPE, JSON.stringify(ids));
          event.dataTransfer.setData('text/plain', image.mediaId);
          setCardDragPreview(event.currentTarget, event.dataTransfer);
        }} onClick={event => { if ((event.target as Element).closest('button, a, input, label')) return; toggleCardSelection(image.mediaId); }}>
          <Thumbnail image={image} gifReady={gifProgress[image.mediaId]?.status === 'ready'} playGifSource={image.mediaType === 'gif' && gifProgress[image.mediaId]?.status !== 'ready'}/>
          <div className="card-body"><label><input type="checkbox" checked={selected.has(image.mediaId)} onChange={event => setSelected(previous => { const next = new Set(previous); event.target.checked ? next.add(image.mediaId) : next.delete(image.mediaId); return next; })}/><span>@{image.author}</span></label><div className="card-links"><button type="button" onClick={() => setPreview(image)}>View</button><a href={image.postUrl} target="_blank" rel="noreferrer">Post ↗</a></div></div>
          <div className="card-footer">{assignmentBadge(image)}{image.mediaType === 'gif' && gifProgress[image.mediaId]?.status !== 'ready' && <span className={`gif-status${gifProgress[image.mediaId]?.status === 'error' ? ' error' : ''}`}>{gifProgress[image.mediaId]?.status === 'error' ? <>{gifProgress[image.mediaId].error || 'Conversion failed'} <button onClick={() => retryGif(image)}>Retry</button></> : gifProgress[image.mediaId]?.status === 'converting' ? `Making GIF · ${gifProgress[image.mediaId].percent}%` : 'GIF queued'}</span>}{image.status === 'failed' && <span className="error" title={image.error}>Failed · retry in batch</span>}<button disabled={running} onClick={() => confirmRemoveImages([image.mediaId])}>Remove</button></div>
        </article>)}
        {!pending.length && <p className="empty">{images.length ? 'No matching items' : 'No media yet'}</p>}
      </div> : <HistoryGallery items={savedPage.rows} emptyMessage={filtering ? 'No matching downloads' : 'No downloads yet'} folders={folders} roots={roots} selected={selectedHistory} onToggle={toggleHistorySelection} onRemove={item => confirmRemoveFromHistory([item.mediaId])} onOpenSaved={item => void openSavedCopy(item)} onConvertLegacy={item => void convertLegacyHistory(item)} legacyProgress={legacyProgress}/>}
      <Pagination page={activePage.page} total={activePage.total} setPage={activePage.setPage}/>
    </section></main>
<footer><div className="footer-message" role="status">{notice}{lastRemoved.length > 0 && <button className="undo-button" disabled={running} onClick={() => void undoRemove()}>Undo collection removal</button>}{lastRemovedHistory.length > 0 && <button className="undo-button" onClick={() => void undoHistoryRemoval()}>Undo history removal</button>}</div><div className="footer-actions">{progress && <span>{progress.done}/{progress.total} saved · {progress.failed} failed · {progress.active} active</span>}{running ? <button className="danger" onClick={() => controller.current?.abort()}>Cancel batch</button> : view === 'pending' && <button className="primary" disabled={!batch.items.length} onClick={reviewDownload}>Download</button>}</div></footer>
    {dialog && <div className="confirm-overlay" onClick={() => { if (!confirming) setConfirmation(null); }}><div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message" onClick={event => event.stopPropagation()}><h2 id="confirm-title">{dialog.title}</h2><p id="confirm-message">{dialog.message}</p><div className="confirm-actions"><button autoFocus disabled={confirming} onClick={() => setConfirmation(null)}>Cancel</button><button className={reviewingDownload ? 'primary' : 'confirm-danger'} disabled={confirming || (reviewingDownload && !batch.items.length)} onClick={() => void acceptConfirmation()}>{dialog.confirmLabel}</button></div></div></div>}
    {preview && <div className="modal" onClick={() => setPreview(null)}><div className="modal-panel" onClick={event => event.stopPropagation()}><button className="close" aria-label="Close preview" onClick={() => setPreview(null)}><CloseIcon/></button><PreviewNavigation index={navigationIndex} length={navigationLength} onNavigate={navigatePreview}/>{previewGifUrl ? <img src={previewGifUrl} alt={`GIF by ${preview.author}`}/> : preview.mediaType === 'video' || preview.mediaType === 'gif' ? <video src={preview.originalUrl} controls autoPlay playsInline/> : <img src={preview.originalUrl.replace('name=orig', 'name=large')} alt={`Preview by ${preview.author}`}/>}<p>@{preview.author} · {preview.mediaId}</p></div></div>}
    {savedPreview && <div className="modal" onClick={closeSavedPreview}><div className="modal-panel" onClick={event => event.stopPropagation()}><button className="close" aria-label="Close saved media" onClick={closeSavedPreview}><CloseIcon/></button><PreviewNavigation index={navigationIndex} length={navigationLength} onNavigate={navigatePreview}/>{savedPreview.filename.toLowerCase().endsWith('.mp4') ? <video src={savedPreview.url} controls autoPlay playsInline/> : <img src={savedPreview.url} alt={savedPreview.filename}/>}<p className="preview-filename" title={savedPreview.filename}>{savedPreview.filename}</p></div></div>}
  </div>;
}

const themeProperties = ['--ic-bg', '--ic-text', '--ic-muted', '--ic-border', '--ic-outline', '--ic-hover', '--ic-selected', '--ic-accent', '--ic-primary-hover', '--ic-glow', '--ic-scheme'] as const;
function applyStoredTheme(theme: unknown) {
  const values = theme && typeof theme === 'object' ? theme as Record<string, unknown> : {};
  for (const name of themeProperties) {
    const value = values[name];
    const valid = name === '--ic-scheme' ? value === 'dark' || value === 'light' : typeof value === 'string' && /^rgba?\([\d.,\s]+\)$/.test(value);
    if (valid) document.documentElement.style.setProperty(name, value as string);
    else document.documentElement.style.removeProperty(name);
  }
}
async function start() {
  try { applyStoredTheme((await chrome.storage.local.get('xTheme')).xTheme); } catch { applyStoredTheme(null); }
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.xTheme) applyStoredTheme(changes.xTheme.newValue); });

  createRoot(document.getElementById('root')!).render(<App/>);
}
void start();
