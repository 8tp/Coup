'use client';

import { create } from 'zustand';
import { invalidateCache } from '../lib/assetResolver';
import { persist } from 'zustand/middleware';

export interface ResourcePack {
  id: string;
  name: string;
  version: string;
  /** Source URL: directory path or blob URL. */
  source: string;
  /** Whether the pack is a .zip blob (true) or a directory path (false). */
  isZip: boolean;
  /** Whether the pack's manifest and entries have been loaded into IndexedDB. */
  loaded: boolean;
  /** Whether this pack is currently enabled (overrides apply when active && enabled). */
  enabled: boolean;
}

export interface ResourcePackState {
  packs: ResourcePack[];
  /** Pack IDs in priority order: first = highest priority. */
  order: string[];
  active: boolean;
  /** Whether pack overrides have finished loading (blocks render until true). */
  packsReady: boolean;
  revision: number;
  addPack: (pack: Omit<ResourcePack, 'loaded' | 'enabled'>) => void;
  removePack: (id: string) => void;
  reorder: (ids: string[]) => void;
  setActive: (active: boolean) => void;
  setLoaded: (id: string, loaded: boolean) => void;
  setPacksReady: (ready: boolean) => void;
  togglePack: (id: string) => void;
}

const STORAGE_KEY = 'coup_resource_packs';

function readSavedOrder(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((id: unknown) => typeof id === 'string');
    return [];
  } catch {
    return [];
  }
}

function saveOrder(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Private mode: choice lasts for this page only.
  }
}

function readSavedActive(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    // Resource packs are on by default; only off if explicitly saved as false.
    return localStorage.getItem('coup_resource_packs_active') !== 'false';
  } catch {
    return true;
  }
}

export const useResourcePackStore = create<ResourcePackState>()(
  persist(
    (set) => ({
      packs: [],
      order: readSavedOrder(),
      active: readSavedActive(),
      packsReady: false,
      revision: 0,

      addPack: (pack) =>
        set((state) => {
          if (state.packs.some((p) => p.id === pack.id)) return state;
          const newPacks = [...state.packs, { ...pack, loaded: false, enabled: true }];
          const newOrder = [...state.order, pack.id];
          saveOrder(newOrder);
          return { packs: newPacks, order: newOrder };
        }),

      removePack: (id) =>
        set((state) => {
          const newPacks = state.packs.filter((p) => p.id !== id);
          const newOrder = state.order.filter((pid) => pid !== id);
          saveOrder(newOrder);
          return { packs: newPacks, order: newOrder };
        }),

      reorder: (ids) =>
        set((state) => {
          saveOrder(ids);
          return { order: ids };
        }),

      setActive: (active) => {
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('coup_resource_packs_active', String(active));
          } catch {
            // Private mode: choice lasts for this page only.
          }
        }
        return set((s) => ({ active, revision: s.revision + 1 }));
      },

      setPacksReady: (ready) => set({ packsReady: ready }),

      setLoaded: (id, loaded) =>
        set((state) => ({
          packs: state.packs.map((p) => (p.id === id ? { ...p, loaded } : p)),
        })),

      togglePack: (id) =>
        set((state) => {
          const packs = state.packs.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p));
          const anyEnabled = packs.some((p) => p.enabled);
          invalidateCache();
          if (anyEnabled && !state.active) {
            if (typeof window !== 'undefined') {
              try { localStorage.setItem('coup_resource_packs_active', 'true'); } catch {}
            }
            return { packs, active: true, revision: state.revision + 1 };
          }
          return { packs, revision: state.revision + 1 };
        }),
    }),
    {
      name: 'coup_resource_pack_state',
      partialize: (state) => ({ packs: state.packs, order: state.order, active: state.active }),
    },
  ),
);
