import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RoomManager } from '@/server/RoomManager';
import { DEFAULT_ROOM_SETTINGS, MIN_PLAYERS, MAX_PLAYERS } from '@/shared/constants';
import { GameMode } from '@/shared/types';

describe('RoomManager matchmaking', () => {
  let manager: RoomManager;

  beforeEach(() => {
    vi.useFakeTimers();
    manager = new RoomManager();
  });

  afterEach(() => {
    manager.destroy();
    vi.useRealTimers();
  });

  describe('joinMatchmakingQueue()', () => {
    it('adds a player to the queue with position 1', () => {
      const result = manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      expect('error' in result).toBe(false);
      if ('error' in result) return;
      expect(result.position).toBe(1);
      expect(result.waiting).toBe(1);
    });

    it('assigns increasing positions to subsequent players', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      const r2 = manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);
      const r3 = manager.joinMatchmakingQueue('s3', 'Carol', GameMode.Classic);
      expect('error' in r2).toBe(false);
      expect('error' in r3).toBe(false);
      if ('error' in r2 || 'error' in r3) return;
      expect(r2.position).toBe(2);
      expect(r2.waiting).toBe(2);
      expect(r3.position).toBe(3);
      expect(r3.waiting).toBe(3);
    });

    it('queues players separately per game mode', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      const r2 = manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Reformation);
      expect('error' in r2).toBe(false);
      if ('error' in r2) return;
      expect(r2.position).toBe(1);
      expect(r2.waiting).toBe(1);
    });

    it('re-joining moves the player to the back of the queue', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);
      const r3 = manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      expect('error' in r3).toBe(false);
      if ('error' in r3) return;
      // Alice is removed and re-added, so she goes behind Bob
      expect(r3.position).toBe(2);
      expect(r3.waiting).toBe(2);
    });
  });

  describe('leaveMatchmakingQueue()', () => {
    it('removes a player from the queue', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      expect(manager.leaveMatchmakingQueue('s1')).toBe(true);
      const status = manager.getQueueStatus('s1');
      expect('error' in status).toBe(true);
    });

    it('returns false for a socket not in the queue', () => {
      expect(manager.leaveMatchmakingQueue('s1')).toBe(false);
    });
  });

  describe('getQueueStatus()', () => {
    it('returns position, waiting count, and game mode', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);
      manager.joinMatchmakingQueue('s3', 'Carol', GameMode.Reformation);

      const status = manager.getQueueStatus('s2');
      expect('error' in status).toBe(false);
      if ('error' in status) return;
      expect(status.position).toBe(2);
      expect(status.waiting).toBe(2);
      expect(status.gameMode).toBe(GameMode.Classic);
    });

    it('returns error for a socket not in the queue', () => {
      const status = manager.getQueueStatus('unknown');
      expect('error' in status).toBe(true);
    });
  });

  describe('getQueueStats()', () => {
    it('counts players per game mode', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);
      manager.joinMatchmakingQueue('s3', 'Carol', GameMode.Reformation);
      manager.joinMatchmakingQueue('s4', 'Dave', GameMode.Reformation);

      const stats = manager.getQueueStats();
      expect(stats[GameMode.Classic]).toBe(2);
      expect(stats[GameMode.Reformation]).toBe(2);
    });

    it('returns zeros when the queue is empty', () => {
      const stats = manager.getQueueStats();
      expect(stats[GameMode.Classic]).toBe(0);
      expect(stats[GameMode.Reformation]).toBe(0);
    });
  });

  describe('processMatchmakingQueue()', () => {
    it('matches two players in the same mode and creates a public room', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);

      manager.processMatchmakingQueue();

      const pending = manager.drainPendingMatches();
      expect(pending).toHaveLength(1);
      expect(pending[0].roomCode).toBeDefined();
      expect(pending[0].gameMode).toBe(GameMode.Classic);
      expect(pending[0].players).toHaveLength(2);

      // Both players got their own credentials
      const ids = pending[0].players.map(p => p.playerId);
      const tokens = pending[0].players.map(p => p.sessionToken);
      expect(ids[0]).not.toBe(ids[1]);
      expect(tokens[0]).not.toBe(tokens[1]);

      // Queue is empty for that mode
      expect(manager.getQueueStats()[GameMode.Classic]).toBe(0);
    });

    it('matches three players and creates a 3-player room', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);
      manager.joinMatchmakingQueue('s3', 'Carol', GameMode.Classic);

      manager.processMatchmakingQueue();

      const pending = manager.drainPendingMatches();
      expect(pending).toHaveLength(1);
      expect(pending[0].players).toHaveLength(3);

      const room = manager.getRoom(pending[0].roomCode);
      expect(room).toBeDefined();
      expect(room!.players).toHaveLength(3);
      expect(room!.players.every(p => p.connected)).toBe(true);
    });

    it('does not match players in different modes', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Reformation);

      manager.processMatchmakingQueue();

      expect(manager.drainPendingMatches()).toHaveLength(0);
      expect(manager.getQueueStats()[GameMode.Classic]).toBe(1);
      expect(manager.getQueueStats()[GameMode.Reformation]).toBe(1);
    });

    it('does not match fewer than 2 players', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);

      manager.processMatchmakingQueue();

      expect(manager.drainPendingMatches()).toHaveLength(0);
      expect(manager.getQueueStats()[GameMode.Classic]).toBe(1);
    });

    it('handles up to 4 players per room', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);
      manager.joinMatchmakingQueue('s3', 'Carol', GameMode.Classic);
      manager.joinMatchmakingQueue('s4', 'Dave', GameMode.Classic);

      manager.processMatchmakingQueue();

      const pending = manager.drainPendingMatches();
      expect(pending).toHaveLength(1);
      expect(pending[0].players).toHaveLength(4);
    });

    it('matches additional players in a second room after the first is full', () => {
      // 6 players: first room takes 4, second room takes 2
      for (let i = 1; i <= 6; i++) {
        manager.joinMatchmakingQueue(`s${i}`, `P${i}`, GameMode.Classic);
      }

      manager.processMatchmakingQueue();

      const pending = manager.drainPendingMatches();
      expect(pending).toHaveLength(2);
      expect(pending[0].players).toHaveLength(4);
      expect(pending[1].players).toHaveLength(2);
    });

    it('sets useInquisitor for Reformation mode', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Reformation);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Reformation);

      manager.processMatchmakingQueue();

      const pending = manager.drainPendingMatches();
      expect(pending).toHaveLength(1);
      expect(pending[0].gameMode).toBe(GameMode.Reformation);

      const room = manager.getRoom(pending[0].roomCode);
      expect(room).toBeDefined();
      expect(room!.settings.gameMode).toBe(GameMode.Reformation);
      expect(room!.settings.useInquisitor).toBe(true);
      expect(room!.settings.isPublic).toBe(true);
    });

    it('removes matched players from the queue', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);

      manager.processMatchmakingQueue();

      expect(manager.getQueueStatus('s1')).toHaveProperty('error');
      expect(manager.getQueueStatus('s2')).toHaveProperty('error');
    });

  it('does not create a room when a player disconnects before matching', () => {
      manager.joinMatchmakingQueue('s1', 'Alice', GameMode.Classic);
      manager.joinMatchmakingQueue('s2', 'Bob', GameMode.Classic);

      // One player disconnects before the match is processed
      manager.removeFromMatchmakingQueue('s1');

      manager.processMatchmakingQueue();

      expect(manager.drainPendingMatches()).toHaveLength(0);
      // Only Bob remains in the queue, so no room is created
      expect(manager.getQueueStats()[GameMode.Classic]).toBe(1);
      const status = manager.getQueueStatus('s2');
      expect('error' in status).toBe(false);
    });

    it('handles leftover players after a full room (2 remaining stay queued)', () => {
      // 5 players: first room takes 4, one stays queued
      for (let i = 1; i <= 5; i++) {
        manager.joinMatchmakingQueue(`s${i}`, `P${i}`, GameMode.Classic);
      }

      manager.processMatchmakingQueue();

      const pending = manager.drainPendingMatches();
      expect(pending).toHaveLength(1);
      expect(pending[0].players).toHaveLength(4);
      expect(manager.getQueueStats()[GameMode.Classic]).toBe(1);
    });
  });
});