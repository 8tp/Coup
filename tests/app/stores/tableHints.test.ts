import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The Table hints setting: on until switched off, and remembered. */
const KEY = 'coup_table_hints';

function browser(saved: Record<string, string> = {}, overrides: Partial<Storage> = {}) {
  const data = new Map(Object.entries(saved));
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
    ...overrides,
  };
  vi.stubGlobal('window', { localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  return data;
}

const load = async () => (await import('@/app/stores/settingsStore')).useSettingsStore;

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('settingsStore tableHintsEnabled', () => {
  it('is on by default', async () => {
    browser();
    expect((await load()).getState().tableHintsEnabled).toBe(true);
  });

  it('is on during server rendering, where there is no window', async () => {
    const store = await load();
    expect(store.getState().tableHintsEnabled).toBe(true);
    expect(() => store.getState().setTableHintsEnabled(false)).not.toThrow();
  });

  it('remembers being switched off, and on again', async () => {
    const data = browser();
    const store = await load();
    store.getState().setTableHintsEnabled(false);
    expect(store.getState().tableHintsEnabled).toBe(false);
    expect(data.get(KEY)).toBe('false');

    vi.resetModules();
    const reloaded = await load();
    expect(reloaded.getState().tableHintsEnabled).toBe(false);
    reloaded.getState().setTableHintsEnabled(true);
    expect(data.get(KEY)).toBe('true');
  });

  it('still switches when storage refuses the write', async () => {
    browser({}, { setItem: () => { throw new Error('QuotaExceededError'); } });
    const store = await load();
    store.getState().setTableHintsEnabled(false);
    expect(store.getState().tableHintsEnabled).toBe(false);
  });
});
