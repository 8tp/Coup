import JSZip from 'jszip';

import { useResourcePackStore } from '../stores/resourcePackStore';
import { registerPackEntries, loadPackOverrides, removePackOverrides } from './assetResolver';

const DB_NAME = 'coup_resource_packs';
const DB_VERSION = 1;
const STORE_NAME = 'packs';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export interface PackManifest {
  id: string;
  name: string;
  version: string;
  assets: Record<string, string>;
}

export interface PackEntry {
  key: string;
  /** File URL for directory (built-in) packs served from the server. */
  url?: string;
  /** Blob for user-uploaded zip packs (converted to data URLs). */
  blob?: Blob;
}

/** In-IndexedDB representation: ArrayBuffer + MIME type (Blob serialization is unreliable on Android). */
export interface StoredEntry {
  key: string;
  data: ArrayBuffer;
  mime: string;
}

/** Load a directory-based pack: fetch manifest.json, then each entry file. */
export async function loadDirectoryPack(
  source: string,
): Promise<{ manifest: PackManifest; entries: PackEntry[] }> {
  const base = source.endsWith('/') ? source : source + '/';
  let manifest: PackManifest;
  try {
    const res = await fetch(base + 'manifest.json');
    if (!res.ok) throw new Error(`Manifest not found: ${res.status}`);
    manifest = (await res.json()) as PackManifest;
  } catch (err) {
    throw new Error(`Failed to load directory pack manifest: ${err instanceof Error ? err.message : String(err)}`);
  }

  const entries: PackEntry[] = [];
  for (const [key, relPath] of Object.entries(manifest.assets)) {
    // Directory packs are served as regular file URLs — no base64 data URLs
    // (which are far too large for CSS background-image on large images).
    entries.push({ key, url: base + relPath });
  }
  return { manifest, entries };
}

/** Load a .zip pack: fetch the zip, parse with JSZip, extract manifest + entries. */
export async function loadZipPack(zipUrl: string, file?: File | Blob): Promise<{ manifest: PackManifest; entries: PackEntry[] }> {
  let zipData: ArrayBuffer;
  try {
    if (file) {
      zipData = await file.arrayBuffer();
    } else {
      const res = await fetch(zipUrl);
      if (!res.ok) throw new Error(`Zip fetch failed: ${res.status}`);
      zipData = await res.arrayBuffer();
    }
  } catch (err) {
    throw new Error(`Failed to fetch zip: ${err instanceof Error ? err.message : String(err)}`);
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipData);
  } catch (err) {
    throw new Error(`Failed to parse zip: ${err instanceof Error ? err.message : String(err)}`);
  }

  let manifest: PackManifest;
  try {
    const manifestFile = zip.file('manifest.json');
    if (!manifestFile) throw new Error('manifest.json not found in zip');
    const text = await manifestFile.async('text');
    manifest = JSON.parse(text) as PackManifest;
  } catch (err) {
    throw new Error(`Failed to read manifest: ${err instanceof Error ? err.message : String(err)}`);
  }

  const entries: PackEntry[] = [];
  const mimeMap: Record<string, string> = {
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
  };
  for (const [key, relPath] of Object.entries(manifest.assets)) {
    const file = zip.file(relPath);
    if (!file) continue;
    try {
      const data = await file.async('uint8array');
      const ext = relPath.slice(relPath.lastIndexOf('.')).toLowerCase();
      const mime = mimeMap[ext] || 'application/octet-stream';
      const blob = new Blob([new Uint8Array(data)], { type: mime });
      entries.push({ key, blob });
    } catch {
      // Skip entries that fail to extract.
    }
  }

  return { manifest, entries };
}

/** Write a pack's manifest + entries to IndexedDB (stores ArrayBuffer + MIME, not Blob). */
export async function savePackToIndexedDB(
  id: string,
  manifest: PackManifest,
  entries: PackEntry[],
): Promise<void> {
  // Collect all ArrayBuffers BEFORE opening the transaction: IndexedDB
  // transactions auto-commit when the microtask queue drains, so awaiting
  // async work mid-transaction causes "The transaction has finished".
  const storedEntries: StoredEntry[] = [];
  for (const e of entries) {
    const ab = await e.blob!.arrayBuffer();
    storedEntries.push({ key: e.key, data: ab, mime: e.blob!.type });
  }

  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);

  const existing = await new Promise<IDBValidKey | undefined>((resolve) => {
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result ? req.result.id : undefined);
    req.onerror = () => resolve(undefined);
  });

  if (existing) {
    await new Promise<void>((resolve, reject) => {
      const req = store.put({ id, name: manifest.name, version: manifest.version, entries: storedEntries });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } else {
    await new Promise<void>((resolve, reject) => {
      const req = store.add({ id, name: manifest.name, version: manifest.version, entries: storedEntries });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}

/** Read a pack's entries from IndexedDB (reconstructs Blobs from ArrayBuffer + MIME). */
export async function readPackFromIndexedDB(id: string): Promise<Map<string, Blob> | null> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);

  const result = await new Promise<any>((resolve, reject) => {
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (!result) return null;

  const entries = new Map<string, Blob>();
  const storedEntries = result.entries;
  if (Array.isArray(storedEntries)) {
    for (const e of storedEntries as StoredEntry[]) {
      const blob = new Blob([e.data], { type: e.mime });
      entries.set(e.key, blob);
    }
  } else if (storedEntries instanceof Map) {
    for (const [key, blob] of storedEntries.entries()) {
      entries.set(key, blob as Blob);
    }
  } else if (storedEntries && typeof storedEntries === 'object') {
    const record = storedEntries as Record<string, Blob>;
    for (const [key, blob] of Object.entries(record)) {
      entries.set(key, blob);
    }
  }
  return entries;
}

/** List all pack IDs stored in IndexedDB. */
export async function listStoredPacks(): Promise<string[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);

  const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
    const req = store.getAllKeys();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return keys.filter((k): k is string => typeof k === 'string');
}

/** Create an object URL from a blob entry for use as an asset URL. */
export function blobUrlFor(entry: Blob): string {
  return URL.createObjectURL(entry);
}

/** Revoke a previously created blob URL. */
export function revokeBlobUrl(url: string): void {
  URL.revokeObjectURL(url);
}

/**
 * Load any pack (directory or .zip) into IndexedDB and register it in the store.
 * `source` is a directory path ending without trailing slash, or a .zip URL.
 * `isZip` tells the loader whether to parse source as a zip archive or a directory.
 */
export async function registerPack(
  id: string,
  name: string,
  version: string,
  source: string,
  isZip: boolean,
  file?: File | Blob,
): Promise<boolean> {
  let result: { manifest: PackManifest; entries: PackEntry[] };
  if (isZip) {
    result = await loadZipPack(source, file);
  } else {
    result = await loadDirectoryPack(source);
  }

  const store = useResourcePackStore.getState();
  if (store.packs.some((p) => p.id === id)) {
    // Update name/version from manifest for already-registered packs.
    useResourcePackStore.setState((st) => ({
      packs: st.packs.map((p) => (p.id === id ? { ...p, name: result.manifest.name, version: result.manifest.version } : p)),
    }));
    await registerPackEntries(id, result.entries);
    return false;
  }

  // Persist user-uploaded zip packs to IndexedDB for app restart recovery.
  // Built-in directory packs (e.g. the example pack) are re-fetched fresh from
  // the server on every load and must NOT shadow the live manifest.
  if (isZip) {
    void savePackToIndexedDB(id, result.manifest, result.entries);
  } else {
    // Drop any previously persisted copy of a built-in pack so IndexedDB
    // never serves stale assets over a live server fetch.
    void (async () => {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
    })();
  }

  // Populate in-memory overrides directly from fresh entries — keep Blobs
  // referenced so object URLs don't break on Android WebView GC.
  await registerPackEntries(id, result.entries);

  store.addPack({ id, name: result.manifest.name, version: result.manifest.version, source, isZip });
  return true;
}

/** Remove a pack from IndexedDB and the store, revoking any blob URLs. */
export async function unregisterPack(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);

  await new Promise<void>((resolve, reject) => {
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });

  removePackOverrides(id);
  useResourcePackStore.getState().removePack(id);
}
