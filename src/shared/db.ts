import { clipMediaId, parseVideoUrl } from './media';
import type { FolderRecord, HistoryRecord, ImageRecord, RootRecord } from './types';

const DB_NAME = 'image-collector-v1';
const STORE = { images: 'images', history: 'history', roots: 'roots', folders: 'folders', gifs: 'gifs' } as const;
let dbPromise: Promise<IDBDatabase> | undefined;

export function db() { return dbPromise ||= new Promise((resolve, reject) => { const req = indexedDB.open(DB_NAME, 2); req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains(STORE.images)) d.createObjectStore(STORE.images, { keyPath: 'mediaId' }); if (!d.objectStoreNames.contains(STORE.history)) d.createObjectStore(STORE.history, { keyPath: 'mediaId' }); if (!d.objectStoreNames.contains(STORE.roots)) d.createObjectStore(STORE.roots, { keyPath: 'id' }); if (!d.objectStoreNames.contains(STORE.folders)) d.createObjectStore(STORE.folders, { keyPath: 'id' }); if (!d.objectStoreNames.contains(STORE.gifs)) d.createObjectStore(STORE.gifs, { keyPath: 'mediaId' }); }; req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }

function request<T>(req: IDBRequest<T>): Promise<T> { return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }

export async function all<T>(store: keyof typeof STORE): Promise<T[]> { return request((await db()).transaction(STORE[store]).objectStore(STORE[store]).getAll()); }
export async function get<T>(store: keyof typeof STORE, key: IDBValidKey): Promise<T | undefined> { return request((await db()).transaction(STORE[store]).objectStore(STORE[store]).get(key)); }
export async function put<T>(store: keyof typeof STORE, value: T) { return request((await db()).transaction(STORE[store], 'readwrite').objectStore(STORE[store]).put(value)); }
export async function remove(store: keyof typeof STORE, key: IDBValidKey) { return request((await db()).transaction(STORE[store], 'readwrite').objectStore(STORE[store]).delete(key)); }

export async function saveFolder(folder: FolderRecord) {
  const tx = (await db()).transaction(STORE.folders, 'readwrite');
  const store = tx.objectStore(STORE.folders);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Could not save the folder'));

    const read = store.get(folder.id);
    read.onsuccess = () => {
      const existing: FolderRecord | undefined = read.result;
      if (existing || folder.path.length) {
        // A scan or metadata edit can finish after the user chooses a new default.
        store.put({ ...folder, isDefault: Boolean(existing?.isDefault) });
      } else {
        const count = store.count();
        count.onsuccess = () => store.put({ ...folder, isDefault: count.result === 0 });
      }
    };
  });
}

export async function setDefaultFolder(id: string) {
  const tx = (await db()).transaction(STORE.folders, 'readwrite');
  const store = tx.objectStore(STORE.folders);
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Could not change the default folder'));

    const read = store.getAll();
    read.onsuccess = () => {
      const folders: FolderRecord[] = read.result;
      if (!folders.some(folder => folder.id === id)) {
        reject(new Error('The selected folder is no longer available'));
        tx.abort();
        return;
      }

      for (const folder of folders) {
        const isDefault = folder.id === id;
        if (Boolean(folder.isDefault) !== isDefault) store.put({ ...folder, isDefault });
      }
    };
  });
}
export async function removeImagesFromCollection(mediaIds: string[]) {
  const tx = (await db()).transaction([STORE.images, STORE.gifs], 'readwrite');
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Could not remove selected images'));

    for (const mediaId of mediaIds) { tx.objectStore(STORE.images).delete(mediaId); tx.objectStore(STORE.gifs).delete(mediaId); }
  });
}

export async function moveImageToHistory(image: HistoryRecord) {
  const tx = (await db()).transaction([STORE.images, STORE.history, STORE.gifs], 'readwrite');
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Could not update download history'));
    tx.onerror = () => reject(tx.error || new Error('Could not update download history'));

    try {
      tx.objectStore(STORE.history).put(image);
      tx.objectStore(STORE.images).delete(image.mediaId);
      tx.objectStore(STORE.gifs).delete(image.mediaId);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

export async function updateHistoryAndClearGif(image: HistoryRecord) {
  const tx = (await db()).transaction([STORE.history, STORE.gifs], 'readwrite');
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Could not update GIF history'));

    tx.objectStore(STORE.history).put(image);
    tx.objectStore(STORE.gifs).delete(image.mediaId);
  });
}

function legacyClipId(record: ImageRecord | HistoryRecord) {
  if (record.mediaType !== 'video' && record.mediaType !== 'gif') return null;
  if (!/^\d+_video_\d+$/.test(record.mediaId)) return null;

  const url = parseVideoUrl(record.originalUrl);
  return url && clipMediaId(record.postId, url);
}

async function containsMedia(store: IDBObjectStore, mediaId: string) {
  if (await request(store.getKey(mediaId)) !== undefined) return true;

  const clip = /^(\d+):clip:/.exec(mediaId);
  if (!clip) return false;

  // Old entries keep their keys so folder assignments, GIF caches and saved filenames stay linked.
  const prefix = `${clip[1]}_video_`;
  const oldClips: (ImageRecord | HistoryRecord)[] = await request(store.getAll(IDBKeyRange.bound(prefix + '0', prefix + ':', false, true)));
  return oldClips.some(record => legacyClipId(record) === mediaId);
}

export async function addImages(images: ImageRecord[]) {
  const database = await db();
  let added = 0;

  for (const image of images) {
    const mediaId = legacyClipId(image) || image.mediaId;
    const tx = database.transaction([STORE.images, STORE.history], 'readwrite');
    const collection = tx.objectStore(STORE.images);
    if (await containsMedia(collection, mediaId) || await containsMedia(tx.objectStore(STORE.history), mediaId)) continue;
    await request(collection.add({ ...image, mediaId }));
    added++;
  }

  return { added, duplicate: images.length - added };
}

export async function downloadedIds(mediaIds: string[]) {
  const store = (await db()).transaction(STORE.history).objectStore(STORE.history);
  const matches = await Promise.all(mediaIds.map(id => containsMedia(store, id)));
  return mediaIds.filter((_, index) => matches[index]);
}

export const getGif = async (mediaId: string): Promise<Blob | undefined> => {
  const cached = await get<{ mediaId: string; bytes: ArrayBuffer }>('gifs', mediaId);
  return cached ? new Blob([cached.bytes], { type: 'image/gif' }) : undefined;
};

export const hasGif = async (mediaId: string): Promise<boolean> => (await request((await db()).transaction(STORE.gifs).objectStore(STORE.gifs).getKey(mediaId))) !== undefined;
export const putGif = async (mediaId: string, blob: Blob) => put('gifs', { mediaId, bytes: await blob.arrayBuffer() });

export async function pruneGifCache() {
  const database = await db();
  const [gifKeys, imageKeys] = await Promise.all([
    request(database.transaction(STORE.gifs).objectStore(STORE.gifs).getAllKeys()),
    request(database.transaction(STORE.images).objectStore(STORE.images).getAllKeys())
  ]);

  const pending = new Set(imageKeys.map(String));
  const stale = gifKeys.filter(key => !pending.has(String(key)));
  if (!stale.length) return 0;
  const tx = database.transaction(STORE.gifs, 'readwrite');
  return new Promise<number>((resolve, reject) => {
    tx.oncomplete = () => resolve(stale.length);
    tx.onabort = () => reject(tx.error || new Error('Could not clear old GIF cache'));
    for (const key of stale) tx.objectStore(STORE.gifs).delete(key);
  });
}
export const images = () => all<ImageRecord>('images');
export const history = () => all<HistoryRecord>('history');
export const roots = () => all<RootRecord>('roots');
export const folders = () => all<FolderRecord>('folders');
