import { useResourcePackStore } from '@/app/stores/resourcePackStore';
import { readPackFromIndexedDB, type PackEntry } from '@/app/lib/resourcePackLoader';

/** A logical asset key, e.g. "cards.duke", "audio.sfx.cardDeal". */
export type AssetKey = string;

/** Registry of default URLs keyed by logical asset key. */
const defaults = new Map<AssetKey, string>();

/**
 * In-memory pack overrides: packId -> Map<AssetKey, { url, blob }>.
 * The Blob is kept referenced so its object URL stays valid (Android WebView
 * GCs unreferenced Blobs, breaking their URLs).
 */
const packOverrides = new Map<string, Map<AssetKey, { url: string; blob: Blob }>>();

/** Cache of resolved URLs: key -> resolved URL. Invalidated when packs change. */
const cache = new Map<AssetKey, string>();

/** Register the default (built-in) URL for a logical asset key. */
export function registerDefault(key: AssetKey, url: string): void {
  defaults.set(key.toLowerCase(), url);
  cache.delete(key.toLowerCase());
}

/** Bulk-register defaults from a record. */
export function registerDefaults(map: Record<AssetKey, string>): void {
  for (const [key, url] of Object.entries(map)) {
    registerDefault(key, url);
  }
}

/** Resolve an asset key to a URL, walking the pack priority stack. */
export function resolveAsset(key: AssetKey): string {
  const normalizedKey = key.toLowerCase();
  const cached = cache.get(normalizedKey);
  if (cached !== undefined) return cached;

  const url = resolveAssetUncached(normalizedKey);
  cache.set(normalizedKey, url);
  return url;
}

/** Clear the resolution cache (call when packs are added/removed/reordered). */
export function invalidateCache(key?: AssetKey): void {
  if (key) {
    cache.delete(key);
  } else {
    cache.clear();
  }
}

/** Return the default URL for a key, without pack overrides. */
export function getDefault(key: AssetKey): string | undefined {
  return defaults.get(key.toLowerCase());
}

function resolveAssetUncached(key: AssetKey): string {
  const { order, active } = useResourcePackStore.getState();
  if (!active || order.length === 0) {
    return defaults.get(key) ?? key;
  }

  for (const packId of order) {
    const overrides = packOverrides.get(packId);
    if (overrides?.has(key)) {
      return overrides.get(key)!.url;
    }
  }

  return defaults.get(key) ?? key;
}

/**
 * Register pack entries directly into the in-memory override cache, keeping
 * Blob references alive so object URLs survive GC (Android WebView collects
 * unreferenced Blobs, breaking their URLs).
 */
export async function registerPackEntries(packId: string, entries: PackEntry[]): Promise<void> {
  const overrides = new Map<AssetKey, { url: string; blob: Blob }>();
  for (const { key, blob } of entries) {
    overrides.set(key.toLowerCase(), { url: URL.createObjectURL(blob), blob });
  }
  packOverrides.set(packId, overrides);
  invalidateCache();
}

/**
 * Load a pack's entries from IndexedDB into the in-memory override cache.
 * Creates blob URLs for each entry. Call this when a pack is loaded/registered.
 */
export async function loadPackOverrides(packId: string): Promise<void> {
  const entries = await readPackFromIndexedDB(packId);
  if (!entries) return;
  const overrides = new Map<AssetKey, { url: string; blob: Blob }>();
  for (const [key, blob] of entries.entries()) {
    overrides.set(key.toLowerCase(), { url: URL.createObjectURL(blob), blob });
  }
  packOverrides.set(packId, overrides);
  invalidateCache();
}

/** Remove a pack's overrides from the in-memory cache, revoking blob URLs. */
export function removePackOverrides(packId: string): void {
  const overrides = packOverrides.get(packId);
  if (overrides) {
    for (const { url } of overrides.values()) {
      URL.revokeObjectURL(url);
    }
  }
  packOverrides.delete(packId);
  invalidateCache();
}

/** Load overrides for all active packs (call on app startup). */
export async function loadAllPackOverrides(): Promise<void> {
  const { order } = useResourcePackStore.getState();
  for (const packId of order) {
    await loadPackOverrides(packId);
  }
  useResourcePackStore.setState((s) => ({ revision: s.revision + 1 }));
}

/**
 * Async resolution: waits for the pack to be loaded in IndexedDB, then
 * resolves the key. Use this during initial load or after adding a pack.
 */
export async function resolveAssetAsync(key: AssetKey): Promise<string> {
  const normalizedKey = key.toLowerCase();
  const cached = cache.get(normalizedKey);
  if (cached !== undefined) return cached;

  const { order, active } = useResourcePackStore.getState();
  if (!active || order.length === 0) {
    return defaults.get(normalizedKey) ?? key;
  }

  for (const packId of order) {
    let overrides = packOverrides.get(packId);
    if (!overrides) {
      await loadPackOverrides(packId);
      overrides = packOverrides.get(packId);
    }
    if (overrides?.has(normalizedKey)) {
      return overrides.get(normalizedKey)!.url;
    }
  }

  const url = defaults.get(normalizedKey) ?? key;
  cache.set(normalizedKey, url);
  return url;
}

/** Pre-resolve all registered default keys against the current pack stack. */
export async function warmCache(): Promise<void> {
  for (const key of defaults.keys()) {
    await resolveAssetAsync(key);
  }
}
