import { filenameFor } from '../shared/media';
import { get, getGif, moveImageToHistory, put } from '../shared/db';
import type { FolderRecord, HistoryRecord, ImageRecord, RootRecord } from '../shared/types';

export interface Progress { total: number; done: number; failed: number; active: number; current?: string }

async function targetFolder(folder: FolderRecord, roots: RootRecord[]) {
  const root = roots.find(item => item.id === folder.rootId);
  if (!root) throw new Error(`Missing working folder: ${folder.name}`);
  let handle = root.handle;

  if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error(`Permission denied: ${root.name}`);
  }

  for (const segment of folder.path) handle = await handle.getDirectoryHandle(segment);
  return handle;
}

export async function uniqueFilename(dir: FileSystemDirectoryHandle, desired: string) {
  const dot = desired.lastIndexOf('.'); const stem = dot < 0 ? desired : desired.slice(0, dot); const ext = dot < 0 ? '' : desired.slice(dot);

  for (let i = 0; i < 10000; i++) {
    const name = i ? `${stem} (${i})${ext}` : desired;
    try { await dir.getFileHandle(name); } catch (error) { if ((error as DOMException).name === 'NotFoundError') return name; throw error; }
  }
  throw new Error('Too many filename collisions');
}

async function fetchOriginal(url: string, mediaType: ImageRecord['mediaType'], signal: AbortSignal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const blob = await response.blob();
      if (mediaType === 'gif' || mediaType === 'video' ? !blob.type.startsWith('video/') : !blob.type.startsWith('image/')) throw new Error('CDN did not return the expected media');
      return blob;
    } catch (error) {
      if (signal.aborted || attempt === 2) throw error;
      await new Promise<void>((resolve, reject) => { const timer = setTimeout(resolve, 600 * 2 ** attempt); signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true }); });
    }
  }
  throw new Error('Download failed');
}

export async function downloadBatch(items: ImageRecord[], folders: FolderRecord[], roots: RootRecord[], signal: AbortSignal, update: (progress: Progress) => void) {
  const progress: Progress = { total: items.length, done: 0, failed: 0, active: 0 }; update({ ...progress });
  const defaultFolder = folders.find(folder => folder.isDefault);
  const destinations = new Map<string, FileSystemDirectoryHandle>();
  const assigned = new Map<string, FolderRecord>();

  for (const item of items) {
    const folder = item.folderId ? folders.find(candidate => candidate.id === item.folderId) : defaultFolder;
    if (item.folderId && !folder) throw new Error(`Assigned folder is missing for ${item.mediaId}. Choose a destination before downloading.`);
    if (!folder) throw new Error('Assign every image or choose a default folder');
    assigned.set(item.mediaId, folder);
    if (!destinations.has(folder.id)) destinations.set(folder.id, await targetFolder(folder, roots));
  }

  const gifItems = items.filter(item => item.mediaType === 'gif');
  const otherItems = items.filter(item => item.mediaType !== 'gif');

  async function worker(queue: ImageRecord[], cursor: { value: number }) {
    while (!signal.aborted && cursor.value < queue.length) {
      const item = queue[cursor.value++]; const folder = assigned.get(item.mediaId)!; const dir = destinations.get(folder.id)!;
      progress.active++; progress.current = item.mediaId; update({ ...progress });
      try {
        const blob = item.mediaType === 'gif' ? await getGif(item.mediaId) : await fetchOriginal(item.originalUrl, item.mediaType, signal);
        if (!blob) throw new Error('GIF is still converting');
        if (signal.aborted) break;

        const filename = await uniqueFilename(dir, filenameFor({ ...item, format: item.mediaType === 'gif' ? 'gif' : item.format }));
        const file = await dir.getFileHandle(filename, { create: true });
        try { const writer = await file.createWritable(); try { await writer.write(blob); await writer.close(); } catch (error) { await writer.abort(); throw error; } }
        catch (error) { await dir.removeEntry(filename).catch(() => undefined); throw error; }

        const root = roots.find(candidate => candidate.id === folder.rootId)!;
        const historical: HistoryRecord = { ...item, format: item.mediaType === 'gif' ? 'gif' : item.format, folderId: folder.id, downloadedAt: Date.now(), filename, folderName: folder.name, rootId: root.id, rootName: root.name, folderPath: [...folder.path] };
        try { await moveImageToHistory(historical); }
        catch (error) {
          // A file without a history entry would be downloaded again next time.
          try { await dir.removeEntry(filename); }
          catch (cleanupError) { throw new Error(`Saved ${filename}, but history failed and the file could not be removed: ${String(cleanupError)}`, { cause: error }); }
          throw error;
        }
        progress.done++;
      } catch (error) {
        if (!signal.aborted) { const current = await get<ImageRecord>('images', item.mediaId); if (current) await put('images', { ...current, status: 'failed', error: String(error) }); progress.failed++; }
      } finally { progress.active--; update({ ...progress }); }
    }
  }

  const otherCursor = { value: 0 };
  const gifCursor = { value: 0 };
  await Promise.all([
    ...Array.from({ length: Math.min(gifItems.length ? 4 : 5, otherItems.length) }, () => worker(otherItems, otherCursor)),
    ...(gifItems.length ? [worker(gifItems, gifCursor)] : [])
  ]);

  return progress;
}
