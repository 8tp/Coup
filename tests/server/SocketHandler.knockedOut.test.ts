import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, Server as HttpServer } from 'http';
import { AddressInfo } from 'net';
import { Server as SocketServer } from 'socket.io';
import { io as createClient, Socket as ClientSocket } from 'socket.io-client';
import { SocketHandler } from '@/server/SocketHandler';
import { RoomManager } from '@/server/RoomManager';
import { GameEngine } from '@/engine/GameEngine';
import { REACTION_RATE_LIMIT_MS } from '@/shared/constants';
import { ClientGameState, ReactionEvent } from '@/shared/types';
import { ClientToServerEvents, RoomResponse, ServerToClientEvents } from '@/shared/protocol';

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
});
