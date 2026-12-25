import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, Server as HttpServer } from 'http';
import { AddressInfo } from 'net';
import { Server as SocketServer } from 'socket.io';
import { io as createClient, Socket as ClientSocket } from 'socket.io-client';
import { SocketHandler } from '@/server/SocketHandler';
import { RoomManager } from '@/server/RoomManager';
import { DEFAULT_ROOM_SETTINGS } from '@/shared/constants';
import { ClientToServerEvents, RoomResponse, ServerToClientEvents } from '@/shared/protocol';

type TestSocket = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

function ack<T>(fn: (resolve: (value: T) => void) => void, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out: ${label}`)), 8000);
    fn(value => { clearTimeout(timer); resolve(value); });
  });
}

function waitForList(socket: TestSocket): Promise<{ rooms: { code: string }[] }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for browser:list')), 8000);
    socket.once('browser:list', (data) => { clearTimeout(timer); resolve(data); });
  });
}

describe('SocketHandler: public room list on privacy toggle', () => {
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

  it('removes a room from the public list when toggled from public to private', async () => {
    const host = await connect();
    const viewer = await connect();

    // Both subscribe to the browser/public list (this emits the current list back)
    host.emit('browser:subscribe');
    viewer.emit('browser:subscribe');
    await waitForList(host);
    await waitForList(viewer);

    // Host creates a public room
    const created = await ack<RoomResponse>(resolve => host.emit('room:create', { playerName: 'Host', isPublic: true }, resolve), 'room:create');
    const roomCode = created.roomCode!;

    // Viewer receives an updated public list containing the new room
    const initialList = await waitForList(viewer);
    expect(initialList.rooms.map(r => r.code)).toContain(roomCode);

    // Host toggles the room to private
    await ack<{ success: boolean }>(resolve => host.emit('room:update_settings', { settings: { ...DEFAULT_ROOM_SETTINGS, isPublic: false } }, resolve), 'room:update_settings');

    // Viewer should receive an updated public list WITHOUT the room
    const updatedList = await waitForList(viewer);
    expect(updatedList.rooms.map(r => r.code)).not.toContain(roomCode);
  });
});
