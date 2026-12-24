'use client';

import { create } from 'zustand';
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
}

export interface ResourcePackState {
  packs: ResourcePack[];
  /** Pack IDs in priority order: first = highest priority. */
  order: string[];
  active: boolean;
  revision: number;
  addPack: (pack: Omit<ResourcePack, 'loaded'>) => void;  removePack: (id: string) => void;
  reorder: (ids: string[]) => void;
  setActive: (active: boolean) => void;
  setLoaded: (id: string, loaded: boolean) => void;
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
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem('coup_resource_packs_active') === 'true';
  } catch {
    return false;
  }
}

export const useResourcePackStore = create<ResourcePackState>()(
  persist(
    (set) => ({
      packs: [],
      order: readSavedOrder(),
      active: readSavedActive(),
      revision: 0,

      addPack: (pack) =>
        set((state) => {
          if (state.packs.some((p) => p.id === pack.id)) return state;
          const newPacks = [...state.packs, { ...pack, loaded: false }];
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
        return set({ active });
      },

      setLoaded: (id, loaded) =>
        set((state) => ({
          packs: state.packs.map((p) => (p.id === id ? { ...p, loaded } : p)),
        })),
    }),
    {
      name: 'coup_resource_pack_state',
      partialize: (state) => ({ packs: state.packs, order: state.order, active: state.active }),
    },
  ),
);
