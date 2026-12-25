import { useResourcePackStore } from '@/app/stores/resourcePackStore';
import { readPackFromIndexedDB, type PackEntry, loadDirectoryPack } from '@/app/lib/resourcePackLoader';

/** A logical asset key, e.g. "cards.duke", "audio.sfx.cardDeal". */
export type AssetKey = string;

/** Registry of default URLs keyed by logical asset key. */
const defaults = new Map<AssetKey, string>();

/**
 * In-memory pack overrides: packId -> Map<AssetKey, data URL>.
 * Data URLs are self-contained base64 strings — no Blob references to GC,
 * works reliably on Android WebView where blob URLs can break.
 */
const packOverrides = new Map<string, Map<AssetKey, string>>();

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
  const state = useResourcePackStore.getState();
  // When packs are active, always resolve live so late-loaded pack overrides
  // (fetched asynchronously) are never masked by a stale cached default.
  if (state.active) {
    return resolveAssetUncached(normalizedKey);
  }
  const cached = cache.get(normalizedKey);
  if (cached !== undefined) return cached;
  const url = defaults.get(normalizedKey) ?? key;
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
  const { order, active, packs } = useResourcePackStore.getState();
  if (!active || order.length === 0) {
    return defaults.get(key) ?? key;
  }

  const enabledSet = new Set(packs.filter((p) => p.enabled).map((p) => p.id));
  for (const packId of order) {
    // Skip disabled packs — their overrides must not apply.
    if (!enabledSet.has(packId)) continue;
    const overrides = packOverrides.get(packId);
    if (overrides?.has(key)) {
      return overrides.get(key)!;
    }
  }

  return defaults.get(key) ?? key;
}

/** Convert a Blob to a data URL (base64). Works on every platform including Android WebView. */
async function blobToDataUrl(blob: Blob): Promise<string> {
  const ab = await blob.arrayBuffer();
  const bytes = new Uint8Array(ab);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:${blob.type};base64,${btoa(binary)}`;
}

/**
 * Register pack entries directly into the in-memory override cache.
 * Directory packs provide file URLs (regular HTTP, small); zip packs provide
 * blobs which are converted to base64 data URLs. No Blob references are kept.
 */
export async function registerPackEntries(packId: string, entries: PackEntry[]): Promise<void> {
  const overrides = new Map<AssetKey, string>();
  for (const { key, url, blob } of entries) {
    overrides.set(key.toLowerCase(), url ?? (blob ? await blobToDataUrl(blob) : ''));
  }
  packOverrides.set(packId, overrides);
  invalidateCache();
  useResourcePackStore.setState((s) => ({ revision: s.revision + 1 }));
}

/** Load a pack's entries from IndexedDB into the in-memory override cache. */
export async function loadPackOverrides(packId: string): Promise<void> {
  const entries = await readPackFromIndexedDB(packId);
  if (!entries) return;
  const overrides = new Map<AssetKey, string>();
  for (const [key, blob] of entries.entries()) {
    overrides.set(key.toLowerCase(), await blobToDataUrl(blob));
  }
  packOverrides.set(packId, overrides);
  invalidateCache();
  useResourcePackStore.setState((s) => ({ revision: s.revision + 1 }));
}

/** Remove a pack's overrides from the in-memory cache. */
export function removePackOverrides(packId: string): void {
  packOverrides.delete(packId);
  invalidateCache();
  useResourcePackStore.setState((s) => ({ revision: s.revision + 1 }));
}

/** Load overrides for all active packs (call on app startup). */
export async function loadAllPackOverrides(): Promise<void> {
  const state = useResourcePackStore.getState();
  // Hydrate persisted zip packs from IndexedDB, and re-fetch directory
  // (built-in) packs live from the server so the resolver always reflects the
  // current manifest — a one-time mount fetch can miss entries transiently.
  for (const packId of state.order) {
    const pack = state.packs.find((p) => p.id === packId);
    if (!pack) continue;
    if (pack.isZip) {
      await loadPackOverrides(packId);
    } else {
      try {
        const { entries } = await loadDirectoryPack(pack.source);
        await registerPackEntries(packId, entries);
      } catch {
        // Keep any previously loaded overrides if the live fetch fails.
      }
    }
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
      return overrides.get(normalizedKey)!;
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
