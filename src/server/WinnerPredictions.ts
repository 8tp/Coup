import { GameStatus, WinnerPrediction } from '../shared/types';
import type { Game } from '../engine/Game';

/**
 * Who each knocked-out player thinks will win, per room, for one game.
 *
 * Table chatter rather than a rule of Coup, so it lives beside the room and
 * not in the engine. Picks are private while the game runs: a living player
 * could read them as information about the table. StateSerializer sends each
 * player only their own, and everyone's once the game is over.
 */
export class WinnerPredictions {
  /** roomCode -> (playerId -> the player they picked) */
  private picks: Map<string, Map<string, string>> = new Map();

  /** Record a pick. Returns the reason it was refused, or null when it stands. */
  pick(roomCode: string, game: Game, playerId: string, targetId: string): string | null {
    if (game.status !== GameStatus.InProgress) return 'The game is over, so picks are closed';
    const player = game.getPlayer(playerId);
    if (!player || player.isAlive) return 'Only knocked-out players can pick a winner';
    if (this.picks.get(roomCode)?.has(playerId)) return 'You already picked a winner';
    const target = game.getPlayer(targetId);
    if (!target) return 'Target not found';
    if (!target.isAlive) return 'Target is eliminated';

    let room = this.picks.get(roomCode);
    if (!room) this.picks.set(roomCode, room = new Map());
    room.set(playerId, targetId);
    return null;
  }

  forRoom(roomCode: string): WinnerPrediction[] {
    return [...(this.picks.get(roomCode) ?? [])].map(([playerId, targetId]) => ({ playerId, targetId }));
  }

  /** A bot has this seat now: the person who picked is gone. */
  drop(roomCode: string, playerId: string): void {
    this.picks.get(roomCode)?.delete(playerId);
  }

  clear(roomCode: string): void {
    this.picks.delete(roomCode);
  }
}
