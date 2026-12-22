import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, Server as HttpServer } from 'http';
import { AddressInfo } from 'net';
import { Server as SocketServer } from 'socket.io';
import { io as createClient, Socket as ClientSocket } from 'socket.io-client';
import { SocketHandler } from '@/server/SocketHandler';
import { RoomManager } from '@/server/RoomManager';
import type { Game } from '@/engine/Game';
import { GameEngine } from '@/engine/GameEngine';
import { RATE_LIMIT_GAME_ACTION_MS, REACTION_RATE_LIMIT_MS } from '@/shared/constants';
import { ClientGameState, ReactionEvent, TurnPhase } from '@/shared/types';
import { ClientToServerEvents, RoomResponse, ServerNotice, ServerToClientEvents } from '@/shared/protocol';

type TestSocket = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

interface Seat {
  socket: TestSocket;
  id: string;
  token: string;
  /** The latest `game:state` this seat's own socket received. */
  state: ClientGameState | null;
}

function ack<T>(fn: (resolve: (value: T) => void) => void, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out: ${label}`)), 4000);
    fn(value => { clearTimeout(timer); resolve(value); });
  });
}

/** What a knocked-out player can still do while the others play on. */
describe('SocketHandler: knocked-out players', () => {
  let httpServer: HttpServer;
  let ioServer: SocketServer<ClientToServerEvents, ServerToClientEvents>;
  let roomManager: RoomManager;
  let port: number;
  const clients: TestSocket[] = [];

  beforeEach(async () => {
    httpServer = createServer();
    ioServer = new SocketServer<ClientToServerEvents, ServerToClientEvents>(httpServer, { cors: { origin: '*' } });
    roomManager = new RoomManager();
    const handler = new SocketHandler(ioServer, roomManager);
    ioServer.on('connection', socket => handler.handleConnection(socket));
    await new Promise<void>(resolve => {
      httpServer.listen(0, () => {
        port = (httpServer.address() as AddressInfo).port;
        resolve();
      });
    });
  });

  afterEach(async () => {
    for (const client of clients) client.disconnect();
    clients.length = 0;
    roomManager.destroy();
    await new Promise<void>(resolve => ioServer.close(() => resolve()));
  });

  async function connect(): Promise<TestSocket> {
    const socket: TestSocket = createClient(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
    clients.push(socket);
    await ack<void>(resolve => socket.on('connect', () => resolve()), 'connect');
    return socket;
  }

  /** Four people at a table with a game running. */
  async function table(): Promise<{ code: string; seats: Seat[]; engine: GameEngine }> {
    const seats: Seat[] = [];
    let code = '';
    for (const [i, name] of ['Ana', 'Ben', 'Cy', 'Dee'].entries()) {
      const socket = await connect();
      const res = await ack<RoomResponse>(resolve => {
        if (i === 0) socket.emit('room:create', { playerName: name, isPublic: true }, resolve);
        else socket.emit('room:join', { roomCode: code, playerName: name }, resolve);
      }, 'sit down');
      code = res.roomCode!;
      const seat: Seat = { socket, id: res.playerId!, token: res.sessionToken!, state: null };
      socket.on('game:state', s => { seat.state = s; });
      seats.push(seat);
    }
    const started = Promise.all(seats.map(s => ack(resolve => s.socket.once('game:state', resolve), 'game:state')));
    seats[0].socket.emit('game:start');
    await started;
    return { code, seats, engine: roomManager.getEngine(code)! };
  }

  /** Turn over both of a player's cards, as if they had lost them. */
  function knockOut(engine: GameEngine, playerId: string): void {
    const player = engine.game.getPlayer(playerId)!;
    player.revealInfluence(0);
    player.revealInfluence(1);
  }

  describe('reactions', () => {
    it('reach the whole table from a knocked-out player, still rate limited', async () => {
      const { seats, engine } = await table();
      const [ana, ben] = seats;
      knockOut(engine, ben.id);

      const seen: ReactionEvent[] = [];
      ana.socket.on('reaction:fired', e => seen.push(e));
      const own = ack<ReactionEvent>(resolve => ben.socket.once('reaction:fired', resolve), 'own reaction');
      ben.socket.emit('reaction:send', { reactionId: 'gg' });
      ben.socket.emit('reaction:send', { reactionId: 'gg' });
      // Their own socket hears it too: that is what draws the bubble at their seat.
      expect(await own).toMatchObject({ playerId: ben.id, reactionId: 'gg' });
      await new Promise(r => setTimeout(r, 100));
      expect(seen).toHaveLength(1);

      await new Promise(r => setTimeout(r, REACTION_RATE_LIMIT_MS));
      ben.socket.emit('reaction:send', { reactionId: 'gg' });
      await new Promise(r => setTimeout(r, 100));
      expect(seen).toHaveLength(2);
    });

    it('are still refused from a spectator who never had a seat', async () => {
      const { code, seats } = await table();
      const watcher = await connect();
      await ack(resolve => watcher.emit('room:spectate', { roomCode: code, playerName: 'Eve' }, resolve), 'room:spectate');
      const seen: ReactionEvent[] = [];
      seats[0].socket.on('reaction:fired', e => seen.push(e));
      watcher.emit('reaction:send', { reactionId: 'gg' });
      await new Promise(r => setTimeout(r, 150));
      expect(seen).toEqual([]);
    });
  });

  describe('winner predictions', () => {
    /** Send a pick and wait for the server's answer to that socket. */
    function pick(seat: Seat, targetId: unknown): Promise<string> {
      return ack<string>(resolve => {
        const done = (answer: string) => {
          seat.socket.off('game:state', onState);
          seat.socket.off('game:error', onError);
          resolve(answer);
        };
        const onState = (s: ClientGameState) => done(`picked:${s.myPrediction}`);
        const onError = (e: ServerNotice) => done(e.code ?? 'no code');
        seat.socket.on('game:state', onState);
        seat.socket.on('game:error', onError);
        seat.socket.emit('game:predict_winner', { targetId } as { targetId: string });
      }, 'game:predict_winner');
    }
    const cooldown = () => new Promise(r => setTimeout(r, RATE_LIMIT_GAME_ACTION_MS + 30));

    /** Everyone but `winner` is out and the engine ends the game itself. */
    async function finish(engine: GameEngine, seats: Seat[], winner: Seat): Promise<void> {
      const over = Promise.all(seats.filter(s => s.socket.connected).map(s => ack<void>(resolve => {
        s.socket.on('game:state', st => { if (st.turnPhase === TurnPhase.GameOver) resolve(); });
      }, 'game over')));
      for (const s of seats) if (s !== winner) knockOut(engine, s.id);
      engine.game.advanceTurn();
      (engine as unknown as { broadcastState(): void }).broadcastState();
      await over;
    }

    it('takes one final pick from a knocked-out player and tells nobody else', async () => {
      const { code, seats, engine } = await table();
      const [ana, ben, cy, dee] = seats;
      knockOut(engine, ben.id);
      knockOut(engine, dee.id);
      const others = [ana, cy, dee];
      others.forEach(s => { s.state = null; });

      expect(await pick(ben, ana.id)).toBe(`picked:${ana.id}`);
      await cooldown();
      expect(others.map(s => s.state)).toEqual([null, null, null]);

      expect(await pick(ben, cy.id)).toBe('predict_already');
      expect(roomManager.predictions.forRoom(code)).toEqual([{ playerId: ben.id, targetId: ana.id }]);

      // The next broadcast still carries only each reader's own pick.
      expect(await pick(dee, cy.id)).toBe(`picked:${cy.id}`);
      (engine as unknown as { broadcastState(): void }).broadcastState();
      await new Promise(r => setTimeout(r, 100));
      expect(seats.map(s => s.state!.myPrediction)).toEqual([undefined, ana.id, undefined, cy.id]);
      expect(seats.every(s => s.state!.predictions === undefined)).toBe(true);
    });

    it('refuses the living, bad targets and rapid fire', async () => {
      const { code, seats, engine } = await table();
      const [ana, ben, cy] = seats;
      expect(await pick(ana, ben.id)).toBe('predict_not_out');

      knockOut(engine, ben.id);
      knockOut(engine, cy.id);
      expect(await pick(ben, 42)).toBe('invalid_request');
      expect(await pick(ben, ana.id)).toBe('rate_limited');
      await cooldown();
      expect(await pick(ben, 'nobody')).toBe('target_not_found');
      await cooldown();
      expect(await pick(ben, cy.id)).toBe('target_eliminated');
      await cooldown();
      expect(await pick(ben, ben.id)).toBe('target_eliminated');
      expect(roomManager.predictions.forRoom(code)).toEqual([]);
    });

    it('refuses a spectator, and anyone in a room with no game', async () => {
      const { code, seats } = await table();
      const socket = await connect();
      await ack(resolve => socket.emit('room:spectate', { roomCode: code, playerName: 'Eve' }, resolve), 'room:spectate');
      const eve: Seat = { socket, id: 'eve', token: '', state: null };
      expect(await pick(eve, seats[0].id)).toBe('not_in_room');

      const host = await connect();
      await ack(resolve => host.emit('room:create', { playerName: 'Fay' }, resolve), 'room:create');
      expect(await pick({ socket: host, id: 'fay', token: '', state: null }, seats[0].id)).toBe('no_game');
    });

    it('keeps the pick through a reconnect', async () => {
      const { code, seats, engine } = await table();
      const [ana, ben] = seats;
      knockOut(engine, ben.id);
      await pick(ben, ana.id);
      ben.socket.disconnect();

      const socket = await connect();
      const restored = ack<ClientGameState>(resolve => socket.once('game:state', resolve), 'state after rejoin');
      await ack(resolve => socket.emit('room:rejoin', { roomCode: code, playerId: ben.id, sessionToken: ben.token }, resolve), 'room:rejoin');
      expect((await restored).myPrediction).toBe(ana.id);
      expect(await pick({ ...ben, socket }, ana.id)).toBe('predict_already');
    });

    it('reveals every pick when the game ends, then refuses more, then forgets them on rematch', async () => {
      const { code, seats, engine } = await table();
      const [ana, ben, cy, dee] = seats;
      knockOut(engine, ben.id);
      knockOut(engine, cy.id);
      await pick(ben, ana.id);
      await pick(cy, dee.id);
      await finish(engine, seats, ana);

      const all = [{ playerId: ben.id, targetId: ana.id }, { playerId: cy.id, targetId: dee.id }];
      for (const s of seats) expect(s.state!.predictions).toEqual(all);
      expect(ben.state!.myPrediction).toBe(ana.id);

      // Dee was knocked out by the move that ended the game and taps too late.
      expect(await pick(dee, ana.id)).toBe('predict_closed');

      const lobby = ack<void>(resolve => ben.socket.once('game:rematch_to_lobby', () => resolve()), 'rematch');
      ana.socket.emit('game:rematch');
      await lobby;
      expect(roomManager.predictions.forRoom(code)).toEqual([]);

      const next = Promise.all(seats.map(s => ack<ClientGameState>(resolve => s.socket.once('game:state', resolve), 'next game')));
      ana.socket.emit('game:start');
      for (const s of await next) {
        expect(s.myPrediction).toBeUndefined();
        expect(s.predictions).toBeUndefined();
      }
    });

    it('drops the pick of a seat a bot takes over, and all of them when the room closes', async () => {
      const { code, seats, engine } = await table();
      const [ana, ben, cy] = seats;
      knockOut(engine, ben.id);
      await pick(ben, ana.id);
      // A bot taking the seat of the player who was picked leaves the pick alone.
      expect(roomManager.replaceWithBot(code, ana.id, 'left')).toBe(true);
      expect(roomManager.predictions.forRoom(code)).toHaveLength(1);
      // A knocked-out seat is never handed over, so stage one that has picked.
      roomManager.predictions.pick(code, { ...engine.game, status: engine.game.status, getPlayer: (id: string) => ({ isAlive: id !== cy.id }) } as unknown as Game, cy.id, ana.id);
      expect(roomManager.predictions.forRoom(code)).toHaveLength(2);
      expect(roomManager.replaceWithBot(code, cy.id, 'left')).toBe(true);
      expect(roomManager.predictions.forRoom(code)).toEqual([{ playerId: ben.id, targetId: ana.id }]);

      (roomManager as unknown as { deleteRoom(code: string, reason: string): void }).deleteRoom(code, 'empty');
      expect(roomManager.predictions.forRoom(code)).toEqual([]);
    });
  });
});
