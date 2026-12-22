import { DEFAULT_ROOM_SETTINGS, QUICK_PLAY_BOT_COUNT } from '@/shared/constants';
import { GameMode, type BotPersonality, type RoomOrigin, type RoomSettings } from '@/shared/types';
import { useGameStore } from '../stores/gameStore';
import { buildBots } from './botFill';
import { savePlayerName } from './playerName';

/**
 * Play vs Bots: which rules it deals, remembering the choice, and the one
 * sequence that opens the room and starts the game. The home screen and the
 * knocked-out panel's New game both start here, so neither can drop the mode.
 */

/** localStorage key for the mode last chosen beside Play vs Bots. */
export const QUICK_PLAY_MODE_STORAGE_KEY = 'coup_quick_play_mode';

export type QuickPlayRules = Pick<RoomSettings, 'gameMode' | 'useInquisitor'>;

/** Play vs Bots' rules for a mode. Reformation includes the Inquisitor, who brings Examine. */
export function quickPlayRules(gameMode: GameMode): QuickPlayRules {
  return { gameMode, useInquisitor: gameMode === GameMode.Reformation };
}

/** The mode chosen last time, or Classic (also when storage is empty, unreadable or absent). */
export function loadQuickPlayMode(): GameMode {
  try {
    return localStorage.getItem(QUICK_PLAY_MODE_STORAGE_KEY) === GameMode.Reformation
      ? GameMode.Reformation
      : GameMode.Classic;
  } catch {
    // No storage: server render, privacy mode or a sandboxed iframe.
    return GameMode.Classic;
  }
}

export function saveQuickPlayMode(gameMode: GameMode): void {
  try {
    localStorage.setItem(QUICK_PLAY_MODE_STORAGE_KEY, gameMode);
  } catch {
    // Remembering the choice is a nicety, never an error.
  }
}

/** The parts of `useSocket` a quick game needs. */
export interface QuickPlaySocket {
  createRoom: (playerName: string, isPublic?: boolean, origin?: RoomOrigin) => Promise<{ roomCode: string; playerId: string }>;
  updateRoomSettings: (settings: RoomSettings) => Promise<void>;
  addBots: (bots: Array<{ name: string; personality: BotPersonality }>) => Promise<unknown>;
  startGame: () => void;
  leaveRoom: () => void;
}

/**
 * Open a private room, set its rules, seat the bots and deal. The game starts
 * only once the server has acknowledged both the rules and the bots. If any
 * step fails, a room that was opened is left again and the error is rethrown.
 */
export async function startQuickPlay(
  socket: QuickPlaySocket,
  playerName: string,
  rules: QuickPlayRules,
): Promise<{ roomCode: string }> {
  const { roomCode, playerId } = await socket.createRoom(playerName, false, 'quick_play');
  try {
    savePlayerName(playerName);
    useGameStore.getState().setRoom(roomCode, playerId);
    await Promise.all([
      socket.updateRoomSettings({ ...DEFAULT_ROOM_SETTINGS, ...rules }),
      socket.addBots(buildBots(QUICK_PLAY_BOT_COUNT, [playerName])),
    ]);
    socket.startGame();
    return { roomCode };
  } catch (error) {
    socket.leaveRoom();
    useGameStore.getState().clearRoom();
    throw error;
  }
}
