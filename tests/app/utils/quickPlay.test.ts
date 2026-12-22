import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUICK_PLAY_BOT_COUNT } from '@/shared/constants';
import { GameMode, type RoomSettings } from '@/shared/types';
import {
  loadQuickPlayMode,
  QUICK_PLAY_MODE_STORAGE_KEY,
  quickPlayRules,
  saveQuickPlayMode,
  startQuickPlay,
  type QuickPlaySocket,
} from '@/app/utils/quickPlay';
import { useGameStore } from '@/app/stores/gameStore';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  };
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });
afterEach(() => {
  vi.unstubAllGlobals();
  useGameStore.getState().clearRoom();
});

describe('the mode choice', () => {
  it('is Classic until something else is chosen', () => {
    expect(loadQuickPlayMode()).toBe(GameMode.Classic);
  });

  it('remembers the last choice, both ways', () => {
    saveQuickPlayMode(GameMode.Reformation);
    expect(loadQuickPlayMode()).toBe(GameMode.Reformation);
    saveQuickPlayMode(GameMode.Classic);
    expect(loadQuickPlayMode()).toBe(GameMode.Classic);
  });

  it('reads an unknown stored value as Classic', () => {
    localStorage.setItem(QUICK_PLAY_MODE_STORAGE_KEY, 'Anarchy');
    expect(loadQuickPlayMode()).toBe(GameMode.Classic);
  });

  it('survives storage that is absent (server render) or throws', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(loadQuickPlayMode()).toBe(GameMode.Classic);
    expect(() => saveQuickPlayMode(GameMode.Reformation)).not.toThrow();

    const blocked = () => { throw new Error('SecurityError'); };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(loadQuickPlayMode()).toBe(GameMode.Classic);
    expect(() => saveQuickPlayMode(GameMode.Reformation)).not.toThrow();
  });

  it('includes the Inquisitor with Reformation only', () => {
    expect(quickPlayRules(GameMode.Reformation)).toEqual({ gameMode: GameMode.Reformation, useInquisitor: true });
    expect(quickPlayRules(GameMode.Classic)).toEqual({ gameMode: GameMode.Classic, useInquisitor: false });
  });
});

describe('startQuickPlay', () => {
  function fakeSocket() {
    const settings = deferred();
    const bots = deferred<string[]>();
    const socket = {
      createRoom: vi.fn(async () => ({ roomCode: 'ABCD', playerId: 'me' })),
      updateRoomSettings: vi.fn((_settings: RoomSettings) => settings.promise),
      addBots: vi.fn(() => bots.promise),
      startGame: vi.fn(),
      leaveRoom: vi.fn(),
    } satisfies QuickPlaySocket;
    return { socket, settings, bots };
  }

  it('starts only after the server has acknowledged the rules and the bots', async () => {
    const { socket, settings, bots } = fakeSocket();
    const started = startQuickPlay(socket, 'Alice', quickPlayRules(GameMode.Reformation));
    await flush();
    expect(socket.createRoom).toHaveBeenCalledWith('Alice', false, 'quick_play');
    expect(socket.updateRoomSettings).toHaveBeenCalledWith(
      expect.objectContaining({ gameMode: GameMode.Reformation, useInquisitor: true, isPublic: false }),
    );
    expect(socket.addBots.mock.calls[0]).toEqual([expect.objectContaining({ length: QUICK_PLAY_BOT_COUNT })]);

    bots.resolve(['b1', 'b2', 'b3']);
    await flush();
    expect(socket.startGame).not.toHaveBeenCalled();

    settings.resolve();
    await expect(started).resolves.toEqual({ roomCode: 'ABCD' });
    expect(socket.startGame).toHaveBeenCalledTimes(1);
    expect(useGameStore.getState().roomCode).toBe('ABCD');
  });

  it('leaves the room and never starts when the rules are refused', async () => {
    const { socket, settings, bots } = fakeSocket();
    const started = startQuickPlay(socket, 'Alice', quickPlayRules(GameMode.Reformation));
    bots.resolve([]);
    settings.reject(new Error('refused'));
    await expect(started).rejects.toThrow('refused');
    expect(socket.startGame).not.toHaveBeenCalled();
    expect(socket.leaveRoom).toHaveBeenCalledTimes(1);
    expect(useGameStore.getState().roomCode).toBeNull();
  });

  it('has no room to leave when the room was never created', async () => {
    const { socket } = fakeSocket();
    socket.createRoom.mockRejectedValueOnce(new Error('full'));
    await expect(startQuickPlay(socket, 'Alice', quickPlayRules(GameMode.Classic))).rejects.toThrow('full');
    expect(socket.leaveRoom).not.toHaveBeenCalled();
  });
});
