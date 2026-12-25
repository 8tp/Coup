import { Server, Socket } from 'socket.io';
import { ClientToServerEvents, ServerToClientEvents } from '../shared/protocol';
import { ActionType, BotPersonality, BotReplaceReason, Character, ClientRoomPlayer, GameMode, GameState, GameStatus, RoomOrigin, TurnPhase } from '../shared/types';
import { MAX_PLAYERS, QUICK_PHRASES, REACTIONS,RATE_LIMIT_ROOM_CREATE_MS, RATE_LIMIT_ROOM_JOIN_MS, RATE_LIMIT_GAME_ACTION_MS, RATE_LIMIT_BOT_ADD_MS } from '../shared/constants';
import { validateName, validateChatMessage } from './ContentFilter';
import { nameKey } from '../shared/textLimits';
import { failedAck, serverErrorPayload } from '../shared/i18n/serverErrors';
import { RoomEvent, RoomManager } from './RoomManager';
import { serializeForPlayer, serializeForSpectator } from './StateSerializer';
import { BotController } from './BotController';
import { FeedbackService } from './feedback';

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const VALID_CHARACTERS = new Set(Object.values(Character));
const VALID_BOT_PERSONALITIES = new Set<string>(['aggressive', 'conservative', 'vengeful', 'deceptive', 'analytical', 'optimal', 'random']);
const VALID_ROOM_ORIGINS = new Set<string>(['standard', 'quick_play', 'practice']);

export interface SocketHandlerOptions {
  /** Accepts in-game feedback notes. Defaults to a log-only service. */
  feedback?: FeedbackService;
}

export class SocketHandler {
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private roomManager: RoomManager;
  /** Track connection count per IP for accurate unique player count. */
  private connectionsByIp: Map<string, number> = new Map();
  /** Per-socket rate limits: socketId -> (eventName -> lastTimestamp) */
  private socketRateLimits: Map<string, Map<string, number>> = new Map();
  private feedback: FeedbackService;
  /** Matchmaking match emission interval timer. */
  private matchEmitInterval: ReturnType<typeof setInterval>;

  constructor(io: Server<ClientToServerEvents, ServerToClientEvents>, roomManager: RoomManager, options: SocketHandlerOptions = {}) {
    this.io = io;
    this.roomManager = roomManager;
    this.feedback = options.feedback ?? new FeedbackService();
    this.roomManager.setRoomEventListener(event => this.handleRoomEvent(event));
    // Emit pending match results to clients every 2 seconds
    this.matchEmitInterval = setInterval(() => this.emitPendingMatches(), 2_000);
  }

  /** Drain pending match results from RoomManager and emit match_found to each player. */
  private emitPendingMatches(): void {
    const pending = this.roomManager.drainPendingMatches();
    for (const match of pending) {
      for (const p of match.players) {
        const sock = this.io.sockets.sockets.get(p.socketId);
        if (sock) {
          sock.emit('matchmaking:match_found', {
            roomCode: match.roomCode,
            playerId: p.playerId,
            sessionToken: p.sessionToken,
            gameMode: match.gameMode,
          });
        }
      }
    }
  }

  /** Broadcast room changes that happened on a timer or automatically. */
  private handleRoomEvent(event: RoomEvent): void {
    if (event.type === 'closed') {
      if (event.wasPublic) this.broadcastPublicRoomList();
      this.broadcastServerStats();
      return;
    }
    if (event.type === 'reset_to_lobby') {
      console.log(`Room ${event.roomCode} reset to lobby (host was not seated in the finished game)`);
      this.announceResetToLobby(event.room, event.promoted);
      return;
    }
    this.broadcastRoomUpdate(event.roomCode);
    this.maybeBroadcastPublicRoomList(event.room, true);
    this.broadcastServerStats();
  }

  /** Tell everyone in a room it's back in the lobby (rematch or automatic reset). */
  private announceResetToLobby(
    room: { code: string; settings: { isPublic: boolean } },
    promoted: Array<{ spectator: { socketId: string; name: string }; playerId: string; sessionToken: string }>,
  ): void {
    this.io.to(room.code).emit('game:rematch_to_lobby');

    // Notify promoted spectators so they switch to player mode
    for (const { spectator, playerId, sessionToken } of promoted) {
      this.io.to(spectator.socketId).emit('spectator:promoted', { playerId, sessionToken });
      console.log(`Spectator ${spectator.name} promoted to player in room ${room.code}`);
    }

    this.broadcastRoomUpdate(room.code);
    this.maybeBroadcastPublicRoomList(room);
    this.broadcastServerStats();
  }

  private checkRateLimit(socketId: string, event: string, limitMs: number): boolean {
    let socketLimits = this.socketRateLimits.get(socketId);
    if (!socketLimits) {
      socketLimits = new Map();
      this.socketRateLimits.set(socketId, socketLimits);
    }
    const now = Date.now();
    const lastTime = socketLimits.get(event) || 0;
    if (now - lastTime < limitMs) {
      return false;
    }
    socketLimits.set(event, now);
    return true;
  }

  private getSocketIp(socket: TypedSocket): string {
    // CF-Connecting-IP is Cloudflare's canonical, non-spoofable client IP header
    const cfIp = socket.handshake.headers['cf-connecting-ip'];
    if (cfIp) {
      return Array.isArray(cfIp) ? cfIp[0] : cfIp;
    }
    // Fall back to X-Forwarded-For for other reverse proxies
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    if (forwarded) {
      const first = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0];
      return first.trim();
    }
    return socket.handshake.address;
  }

  private trackConnection(socket: TypedSocket): void {
    const ip = this.getSocketIp(socket);
    this.connectionsByIp.set(ip, (this.connectionsByIp.get(ip) || 0) + 1);
  }

  private untrackConnection(socket: TypedSocket): void {
    const ip = this.getSocketIp(socket);
    const count = (this.connectionsByIp.get(ip) || 1) - 1;
    if (count <= 0) {
      this.connectionsByIp.delete(ip);
    } else {
      this.connectionsByIp.set(ip, count);
    }
  }

  handleConnection(socket: TypedSocket): void {
    console.log(`Client connected: ${socket.id}`);
    this.trackConnection(socket);
    this.broadcastServerStats();

    // Catch-all for any unhandled errors in socket handlers
    socket.onAny(() => {}); // no-op, just ensures listener setup
    socket.on('error', (err) => {
      console.error(`Socket error for ${socket.id}:`, err);
    });

    socket.on('room:create', (data, callback) => {
      if (typeof callback !== 'function') return;
      try {
        if (this.roomManager.hasSocketMembership(socket.id)) {
          callback(failedAck('Socket is already a room member'));
          return;
        }
        if (!data || typeof data.playerName !== 'string') {
          callback(failedAck('Invalid player name'));
          return;
        }
        if (!this.checkRateLimit(socket.id, 'room:create', RATE_LIMIT_ROOM_CREATE_MS)) {
          callback(failedAck('Too many requests, please wait'));
          return;
        }

        const nameResult = validateName(data.playerName);
        if (!nameResult.valid) {
          callback(failedAck(nameResult.error));
          return;
        }

        const origin: RoomOrigin = typeof data.origin === 'string' && VALID_ROOM_ORIGINS.has(data.origin)
          ? data.origin as RoomOrigin
          : 'standard';
        const result = this.roomManager.createRoom(nameResult.sanitized, socket.id, data.isPublic, origin, data.locale);
        socket.leave('browser');
        socket.join(result.room.code);
        callback({
          success: true,
          roomCode: result.room.code,
          playerId: result.playerId,
          sessionToken: result.sessionToken,
        });

        console.log(`Room ${result.room.code} created by ${nameResult.sanitized}`);
        this.broadcastRoomUpdate(result.room.code);
        this.maybeBroadcastPublicRoomList(result.room);
      } catch (err) {
        console.error('Error in room:create handler:', err);
        callback(failedAck('Internal server error'));
      }
    });

    socket.on('room:join', (data, callback) => {
      if (typeof callback !== 'function') return;
      try {
        if (!data || typeof data.playerName !== 'string' || typeof data.roomCode !== 'string') {
          callback(failedAck('Invalid join data'));
          return;
        }
        if (this.roomManager.hasSocketMembership(socket.id)) {
          callback(failedAck('Socket is already a room member'));
          return;
        }
        if (!this.checkRateLimit(socket.id, 'room:join', RATE_LIMIT_ROOM_JOIN_MS)) {
          callback(failedAck('Too many requests, please wait'));
          return;
        }

        const nameResult = validateName(data.playerName);
        const code = data.roomCode?.trim().toUpperCase();
        if (!nameResult.valid) {
          callback(failedAck(nameResult.error));
          return;
        }
        if (!code) {
          callback(failedAck('Invalid room code'));
          return;
        }

        const result = this.roomManager.joinRoom(code, nameResult.sanitized, socket.id, data.locale);
        if ('error' in result) {
          callback(failedAck(result.error));
          return;
        }

        socket.leave('browser');
        socket.join(result.room.code);
        console.log(`Player ${nameResult.sanitized} joined room ${result.room.code}`);
        callback({
          success: true,
          roomCode: result.room.code,
          playerId: result.playerId,
          sessionToken: result.sessionToken,
        });

        this.broadcastRoomUpdate(result.room.code);
        this.maybeBroadcastPublicRoomList(result.room);
      } catch (err) {
        console.error('Error in room:join handler:', err);
        callback(failedAck('Internal server error'));
      }
    });

    socket.on('room:rejoin', (data, callback) => {
      if (typeof callback !== 'function') return;
      try {
        if (!data || typeof data.roomCode !== 'string' || typeof data.playerId !== 'string') {
          callback(failedAck('Invalid rejoin data'));
          return;
        }
        const code = data.roomCode?.trim().toUpperCase();
        if (!code || !data.playerId) {
          callback(failedAck('Invalid rejoin data'));
          return;
        }

        const previousSocketId = this.roomManager.getRoom(code)?.players.find(player => player.id === data.playerId)?.socketId;
        const result = this.roomManager.rejoinRoom(code, data.playerId, socket.id, data.sessionToken);
        if ('error' in result) {
          callback(failedAck(result.error));
          return;
        }

        // Cancel disconnect timer on successful rejoin
        this.roomManager.cancelDisconnectTimer(code, data.playerId);
        this.roomManager.touchRoom(code);

        socket.join(result.room.code);
        if (previousSocketId && previousSocketId !== socket.id) {
          this.io.sockets.sockets.get(previousSocketId)?.leave(result.room.code);
        }
        console.log(`Player ${result.player.name} rejoined room ${result.room.code}`);
        callback({
          success: true,
          roomCode: result.room.code,
          playerId: result.player.id,
        });

        this.broadcastRoomUpdate(result.room.code);

        // If this player has a seat in the current (or just-finished) game, send its state.
        // Players who joined after the game ended stay in the lobby view.
        const engine = this.roomManager.getEngine(code);
        if (engine && engine.game.getPlayer(result.player.id)) {
          const state = engine.getFullState();
          socket.emit('game:state', serializeForPlayer(state, result.player.id, result.room.players, this.roomManager.predictions.forRoom(result.room.code)));
        }

        // Send chat history
        const chatHistory = this.roomManager.getChatHistory(code);
        if (chatHistory.length > 0) {
          socket.emit('chat:history', { messages: chatHistory });
        }
      } catch (err) {
        console.error('Error in room:rejoin handler:', err);
        callback(failedAck('Internal server error'));
      }
    });

    socket.on('room:leave', () => {
      this.handleLeave(socket, true);
    });

    socket.on('room:remove_player', (data, callback) => {
      if (typeof callback !== 'function') return;
      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) {
        callback(failedAck('Not in a room'));
        return;
      }
      if (found.player.id !== found.room.hostId) {
        callback(failedAck('Only the host can remove players'));
        return;
      }
      if (!data?.playerId || typeof data.playerId !== 'string') {
        callback(failedAck('Invalid player'));
        return;
      }

      const wasPublic = found.room.settings.isPublic;
      const result = this.roomManager.removePlayer(found.room.code, data.playerId);
      if ('error' in result) {
        callback(failedAck(result.error));
        return;
      }

      if (result.removedPlayer.socketId) {
        this.io.to(result.removedPlayer.socketId).emit('room:removed', serverErrorPayload(`You were removed from room ${found.room.code}.`));
        this.io.sockets.sockets.get(result.removedPlayer.socketId)?.leave(found.room.code);
      }

      callback({ success: true });
      this.broadcastRoomUpdate(found.room.code);
      this.maybeBroadcastPublicRoomList(found.room, wasPublic);
    });

    socket.on('room:remove_spectator', (data, callback) => {
      if (typeof callback !== 'function') return;
      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) {
        callback(failedAck('Not in a room'));
        return;
      }
      if (found.player.id !== found.room.hostId) {
        callback(failedAck('Only the host can remove spectators'));
        return;
      }
      // No game-state guard here: spectators can only ever join a live game, so
      // gating removal on `!room.gameState` would make host moderation unreachable.
      if (!data?.spectatorId || typeof data.spectatorId !== 'string') {
        callback(failedAck('Invalid spectator'));
        return;
      }

      const result = this.roomManager.removeSpectatorById(found.room.code, data.spectatorId);
      if ('error' in result) {
        callback(failedAck(result.error));
        return;
      }

      this.io.to(result.spectator.socketId).emit('room:removed', serverErrorPayload(`You were removed from room ${found.room.code}.`));
      this.io.sockets.sockets.get(result.spectator.socketId)?.leave(found.room.code);

      callback({ success: true });
      this.broadcastRoomUpdate(found.room.code);
    });

    // ─── Room Browser ───

    socket.on('browser:subscribe', () => {
      socket.join('browser');
      socket.emit('browser:list', { rooms: this.roomManager.getPublicRooms() });
      socket.emit('server:stats', {
        playersOnline: this.connectionsByIp.size,
        gamesInProgress: this.roomManager.getActiveGameCount(),
      });
    });

    socket.on('browser:unsubscribe', () => {
      socket.leave('browser');
    });

    // ─── Spectators ───

    socket.on('room:spectate', (data, callback) => {
      if (typeof callback !== 'function') return;
      try {
        if (!data || typeof data.playerName !== 'string' || typeof data.roomCode !== 'string') {
          callback(failedAck('Invalid spectate data'));
          return;
        }
        if (this.roomManager.hasSocketMembership(socket.id)) {
          callback(failedAck('Socket is already a room member'));
          return;
        }
        if (!this.checkRateLimit(socket.id, 'room:spectate', RATE_LIMIT_ROOM_JOIN_MS)) {
          callback(failedAck('Too many requests, please wait'));
          return;
        }

        const nameResult = validateName(data.playerName);
        const code = data.roomCode?.trim().toUpperCase();
        if (!nameResult.valid) {
          callback(failedAck(nameResult.error));
          return;
        }
        if (!code) {
          callback(failedAck('Invalid room code'));
          return;
        }

        const room = this.roomManager.getRoom(code);
        if (!room) {
          callback(failedAck('Room not found'));
          return;
        }

        const result = this.roomManager.addSpectator(code, nameResult.sanitized, socket.id, data.locale);
        if ('error' in result) {
          callback(failedAck(result.error));
          return;
        }

        socket.leave('browser');
        socket.join(code);
        console.log(`Spectator ${nameResult.sanitized} watching room ${code}`);
        callback({
          success: true,
          roomCode: code,
          spectatorId: result.spectatorId,
        });

        this.broadcastRoomUpdate(code);

        // Send current game state if game is in progress
        const engine = this.roomManager.getEngine(code);
        if (engine) {
          const state = engine.getFullState();
          socket.emit('game:state', serializeForSpectator(state, result.spectatorId, room.players, this.roomManager.predictions.forRoom(room.code)));
        }

        // Send chat history
        const chatHistory = this.roomManager.getChatHistory(code);
        if (chatHistory.length > 0) {
          socket.emit('chat:history', { messages: chatHistory });
        }
      } catch (err) {
        console.error('Error in room:spectate handler:', err);
        callback(failedAck('Internal server error'));
      }
    });

    socket.on('room:stop_spectating', () => {
      this.handleSpectatorLeave(socket);
    });

    // ─── Bots ───

    socket.on('bot:add', (data, callback) => {
      if (typeof callback !== 'function') return;
      if (!data || typeof data.name !== 'string' || typeof data.personality !== 'string') {
        callback(failedAck('Invalid bot data'));
        return;
      }
      if (!this.checkRateLimit(socket.id, 'bot:add', RATE_LIMIT_BOT_ADD_MS)) {
        callback(failedAck('Too many requests, please wait'));
        return;
      }

      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) {
        callback(failedAck('Not in a room'));
        return;
      }
      if (found.player.id !== found.room.hostId) {
        callback(failedAck('Only the host can add bots'));
        return;
      }

      if (!VALID_BOT_PERSONALITIES.has(data.personality)) {
        callback(failedAck('Invalid bot personality'));
        return;
      }

      const nameResult = validateName(data.name);
      if (!nameResult.valid) {
        callback(failedAck(nameResult.error));
        return;
      }

      const result = this.roomManager.addBot(found.room.code, nameResult.sanitized, data.personality);
      if ('error' in result) {
        callback(failedAck(result.error));
        return;
      }

      callback({ success: true, botId: result.botId });
      this.broadcastRoomUpdate(found.room.code);
      this.maybeBroadcastPublicRoomList(found.room);
    });

    socket.on('bot:add_many', (data, callback) => {
      if (typeof callback !== 'function') return;
      if (!data || !Array.isArray(data.bots) || data.bots.length < 1 || data.bots.length >= MAX_PLAYERS) {
        callback(failedAck('Invalid bot data'));
        return;
      }
      if (!this.checkRateLimit(socket.id, 'bot:add', RATE_LIMIT_BOT_ADD_MS)) {
        callback(failedAck('Too many requests, please wait'));
        return;
      }

      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) {
        callback(failedAck('Not in a room'));
        return;
      }
      if (found.player.id !== found.room.hostId) {
        callback(failedAck('Only the host can add bots'));
        return;
      }
      if (found.room.players.length + data.bots.length > MAX_PLAYERS) {
        callback(failedAck('Room is full'));
        return;
      }

      const existingNames = new Set(found.room.players.map(player => nameKey(player.name)));
      const validatedBots: Array<{ name: string; personality: BotPersonality }> = [];
      for (const bot of data.bots) {
        if (!bot || typeof bot.name !== 'string' || typeof bot.personality !== 'string') {
          callback(failedAck('Invalid bot data'));
          return;
        }
        if (!VALID_BOT_PERSONALITIES.has(bot.personality)) {
          callback(failedAck('Invalid bot personality'));
          return;
        }
        const nameResult = validateName(bot.name);
        if (!nameResult.valid) {
          callback(failedAck(nameResult.error));
          return;
        }
        const normalizedName = nameKey(nameResult.sanitized);
        if (existingNames.has(normalizedName)) {
          callback(failedAck('Name already taken in this room'));
          return;
        }
        existingNames.add(normalizedName);
        validatedBots.push({
          name: nameResult.sanitized,
          personality: bot.personality as BotPersonality,
        });
      }

      const botIds: string[] = [];
      for (const bot of validatedBots) {
        const result = this.roomManager.addBot(found.room.code, bot.name, bot.personality);
        if ('error' in result) {
          for (const botId of botIds) this.roomManager.removeBot(found.room.code, botId);
          callback(failedAck(result.error));
          return;
        }
        botIds.push(result.botId);
      }

      callback({ success: true, botIds });
      this.broadcastRoomUpdate(found.room.code);
      this.maybeBroadcastPublicRoomList(found.room);
    });

    socket.on('bot:remove', (data, callback) => {
      if (typeof callback !== 'function') return;
      if (!data || typeof data.botId !== 'string') {
        callback(failedAck('Invalid bot'));
        return;
      }
      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) {
        callback(failedAck('Not in a room'));
        return;
      }
      if (found.player.id !== found.room.hostId) {
        callback(failedAck('Only the host can remove bots'));
        return;
      }

      const result = this.roomManager.removeBot(found.room.code, data.botId);
      if ('error' in result) {
        callback(failedAck(result.error));
        return;
      }

      callback({ success: true });
      this.broadcastRoomUpdate(found.room.code);
      this.maybeBroadcastPublicRoomList(found.room);
    });

    socket.on('room:update_settings', (data, callback) => {
      if (typeof callback !== 'function') return;
      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) {
        callback(failedAck('Not in a room'));
        return;
      }
      if (found.player.id !== found.room.hostId) {
        callback(failedAck('Only the host can change settings'));
        return;
      }

      if (!data?.settings || typeof data.settings !== 'object') {
        callback(failedAck('Invalid settings'));
        return;
      }

      const wasPublic = found.room.settings.isPublic;
      const result = this.roomManager.updateSettings(found.room.code, data.settings);
      if ('error' in result) {
        callback(failedAck(result.error));
        return;
      }

      callback({ success: true });
      this.broadcastRoomUpdate(found.room.code);
      this.maybeBroadcastPublicRoomList(found.room, wasPublic);
    });

    socket.on('game:start', () => {
      try {
        const found = this.roomManager.getPlayerRoom(socket.id);
        if (!found) {
          socket.emit('game:error', serverErrorPayload('Not in a room'));
          return;
        }

        if (found.player.id !== found.room.hostId) {
          socket.emit('game:error', serverErrorPayload('Only the host can start the game'));
          return;
        }

        const startingRoomCode = found.room.code;
        const result = this.roomManager.startGame(startingRoomCode, {
          // Seated humans who were mid-reconnect at start get the normal in-game grace.
          onDisconnectedSeatExpired: (playerId) => this.handleBotReplacement(startingRoomCode, playerId, 'disconnect'),
        });
        if ('error' in result) {
          socket.emit('game:error', serverErrorPayload(result.error));
          return;
        }

        const engine = result;
        const roomCode = found.room.code;
        console.log(`Game started in room ${roomCode} with ${found.room.players.length} players`);

        // Create BotController if there are bots in the room
        const botPlayers = found.room.players.filter(p => p.isBot);
        if (botPlayers.length > 0) {
          const botMinReactionMs = (found.room.settings.botMinReactionSeconds ?? 2) * 1000;
          const botController = new BotController(engine, botPlayers, botMinReactionMs);
          this.roomManager.setBotController(roomCode, botController);
          this.wireBotEmoteCallback(roomCode, botController);
        }

        engine.setOnPlayerTimeout((playerId) => {
          try {
            this.handlePlayerTimeout(roomCode, playerId);
          } catch (err) {
            console.error(`Error in player timeout callback for room ${roomCode}:`, err);
          }
        });

        engine.setOnStateChange((state: GameState) => {
          try {
            this.broadcastGameState(roomCode, state);

            // Increment win count immediately when game ends
            if (state.turnPhase === TurnPhase.GameOver && state.winnerId) {
              const room = this.roomManager.getRoom(roomCode);
              if (room && !room.lastWinnerId) {
                const winner = room.players.find(p => p.id === state.winnerId);
                if (winner) {
                  winner.wins = (winner.wins || 0) + 1;
                  console.log(`Game finished in room ${roomCode} — winner: ${winner.name}`);
                }
                room.lastWinnerId = state.winnerId;
                this.roomManager.onGameFinished(roomCode);
                this.broadcastRoomUpdate(roomCode);
                // Finished rooms become joinable again
                this.maybeBroadcastPublicRoomList(room);
                this.broadcastServerStats();
              }
            }

            // Dynamically look up BotController so mid-game additions are picked up
            this.roomManager.getBotController(roomCode)?.onStateChange();
          } catch (err) {
            console.error(`Error in state change callback for room ${roomCode}:`, err);
          }
        });

        this.broadcastGameState(roomCode, engine.getFullState());
        // Trigger initial bot evaluation
        this.roomManager.getBotController(roomCode)?.onStateChange();
        this.maybeBroadcastPublicRoomList(found.room);
        this.broadcastServerStats();
      } catch (err) {
        console.error('Error in game:start handler:', err);
        socket.emit('game:error', serverErrorPayload('Failed to start game'));
      }
    });

    // ─── Chat ───

    socket.on('chat:send', (data) => {
      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) return;
      this.roomManager.touchRoom(found.room.code);

      if (!data || typeof data.message !== 'string') return;
      // A quick phrase is sent by id; its English is what older clients see.
      const phrase = QUICK_PHRASES.find(p => p.id === data.phraseId);
      const msgResult = validateChatMessage(phrase ? phrase.text : data.message);
      if (!msgResult.valid) {
        socket.emit('room:error', serverErrorPayload(msgResult.error));
        return;
      }

      const result = this.roomManager.addChatMessage(
        found.room.code,
        found.player.id,
        found.player.name,
        msgResult.sanitized,
        undefined,
        phrase?.id,
      );
      if ('error' in result) {
        socket.emit('room:error', serverErrorPayload(result.error));
        return;
      }

      this.io.to(found.room.code).emit('chat:message', result);
    });

    // ─── Reactions ───

    socket.on('reaction:send', (data) => {
      const found = this.roomManager.getPlayerRoom(socket.id);
      if (!found) return;
      if (found.player.isBot) return;
      this.roomManager.touchRoom(found.room.code);

      if (!data || typeof data.reactionId !== 'string') return;
      const reactionId = data.reactionId;
      const reaction = REACTIONS.find(r => r.id === reactionId);
      if (!reaction) return;

      if (!this.roomManager.canSendReaction(found.player.id)) return;

      this.io.to(found.room.code).emit('reaction:fired', {
        playerId: found.player.id,
        reactionId,
        timestamp: Date.now(),
      });

      // Add reaction to chat log (same as bot emotes)
      const chatMsg = this.roomManager.addChatMessage(
        found.room.code,
        found.player.id,
        found.player.name,
        `${reaction.emoji} ${reaction.label}`,
        reaction.id,
      );
      if (!('error' in chatMsg)) {
        this.io.to(found.room.code).emit('chat:message', chatMsg);
      }
    });

    // ─── Feedback ───
    // Works with or without a room. Room context comes from this socket's
    // membership, so the client never sends a room code or name.

    socket.on('feedback:send', (data, callback) => {
      if (typeof callback !== 'function') return;
      try {
        const snapshot = this.roomManager.getFeedbackSnapshot(socket.id);
        callback(this.feedback.submit(socket.id, data, snapshot));
      } catch (err) {
        console.error('Error in feedback:send handler:', err);
        callback({ success: false, error: 'server_error' });
      }
    });

    // ─── Rematch ───

    socket.on('game:rematch', () => {
      try {
        const found = this.roomManager.getPlayerRoom(socket.id);
        if (!found) {
          socket.emit('game:error', serverErrorPayload('Not in a room'));
          return;
        }

        // If the host has dropped, any connected human may start the rematch
        // rather than leaving the whole table stuck on the game-over screen.
        const host = found.room.players.find(p => p.id === found.room.hostId);
        const hostAvailable = !!host && !host.isBot && host.connected;
        if (found.player.id !== found.room.hostId && (hostAvailable || found.player.isBot)) {
          socket.emit('game:error', serverErrorPayload('Only the host can start a rematch'));
          return;
        }

        // Check the engine's live state, not the stale room.gameState snapshot
        const engine = this.roomManager.getEngine(found.room.code);
        const isFinished = engine
          ? engine.game.status === GameStatus.Finished
          : found.room.gameState?.status === GameStatus.Finished;
        if (!isFinished) {
          socket.emit('game:error', serverErrorPayload('Game is not finished'));
          return;
        }

        console.log(`Rematch initiated in room ${found.room.code}`);
        const result = this.roomManager.resetToLobby(found.room.code);
        if (!result) return;

        const { room, promoted } = result;
        if (room.hostId !== found.player.id && !room.players.some(p => p.id === room.hostId && p.connected)) {
          room.hostId = found.player.id;
        }
        this.announceResetToLobby(room, promoted);
      } catch (err) {
        console.error('Error in game:rematch handler:', err);
        socket.emit('game:error', serverErrorPayload('Failed to start rematch'));
      }
    });

    // ─── Game Actions ───

    socket.on('game:action', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (!data || !data.action || !Object.values(ActionType).includes(data.action as ActionType)) {
        socket.emit('game:error', serverErrorPayload('Invalid action'));
        return;
      }

      if (data.targetId !== undefined && typeof data.targetId !== 'string') {
        socket.emit('game:error', serverErrorPayload('Invalid target'));
        return;
      }

      const error = ctx.engine.handleAction(ctx.player.id, data.action, data.targetId);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:challenge', () => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      const error = ctx.engine.handleChallenge(ctx.player.id);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:pass_challenge', () => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      const error = ctx.engine.handlePassChallenge(ctx.player.id);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:block', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (!data || !VALID_CHARACTERS.has(data.character)) {
        socket.emit('game:error', serverErrorPayload('Invalid character'));
        return;
      }

      const error = ctx.engine.handleBlock(ctx.player.id, data.character);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:pass_block', () => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      const error = ctx.engine.handlePassBlock(ctx.player.id);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:challenge_block', () => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      const error = ctx.engine.handleChallengeBlock(ctx.player.id);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:pass_challenge_block', () => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      const error = ctx.engine.handlePassChallengeBlock(ctx.player.id);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:choose_influence_loss', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (!data || (data.influenceIndex !== 0 && data.influenceIndex !== 1)) {
        socket.emit('game:error', serverErrorPayload('Invalid influence index'));
        return;
      }

      const error = ctx.engine.handleChooseInfluenceLoss(ctx.player.id, data.influenceIndex);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:choose_exchange', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (!data || !Array.isArray(data.keepIndices) || !data.keepIndices.every((i: unknown) => typeof i === 'number')) {
        socket.emit('game:error', serverErrorPayload('Invalid exchange selection'));
        return;
      }

      const error = ctx.engine.handleChooseExchange(ctx.player.id, data.keepIndices);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    // ─── Reformation expansion actions ───

    socket.on('game:convert', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (data && data.targetId !== undefined && typeof data.targetId !== 'string') {
        socket.emit('game:error', serverErrorPayload('Invalid target'));
        return;
      }

      const error = ctx.engine.handleConvert(ctx.player.id, data?.targetId);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:embezzle', () => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      const error = ctx.engine.handleEmbezzle(ctx.player.id);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:choose_examine_influence', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (!data || !Number.isInteger(data.influenceIndex)) {
        socket.emit('game:error', serverErrorPayload('Invalid examine influence'));
        return;
      }

      const error = ctx.engine.handleChooseExamineInfluence(ctx.player.id, data.influenceIndex);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:examine_decision', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (!data || typeof data.forceSwap !== 'boolean') {
        socket.emit('game:error', serverErrorPayload('Invalid examine decision'));
        return;
      }

      const error = ctx.engine.handleExamineDecision(ctx.player.id, data.forceSwap);
      if (error) socket.emit('game:error', serverErrorPayload(error));
    });

    socket.on('game:predict_winner', (data) => {
      if (!this.checkRateLimit(socket.id, 'game:action', RATE_LIMIT_GAME_ACTION_MS)) {
        socket.emit('game:error', serverErrorPayload('Too many requests, please wait'));
        return;
      }

      const ctx = this.getGameContext(socket);
      if (!ctx) return;

      if (!data || typeof data.targetId !== 'string') {
        socket.emit('game:error', serverErrorPayload('Invalid target'));
        return;
      }

      const { predictions } = this.roomManager;
      const error = predictions.pick(ctx.room.code, ctx.engine.game, ctx.player.id, data.targetId);
      if (error) {
        socket.emit('game:error', serverErrorPayload(error));
        return;
      }
      // Only the picker hears about it: picks stay private until the game is over.
      socket.emit('game:state', serializeForPlayer(ctx.engine.getFullState(), ctx.player.id, ctx.room.players, predictions.forRoom(ctx.room.code)));
    });

    // ─── Matchmaking ───

    socket.on('matchmaking:join_queue', (data, callback) => {
      if (typeof callback !== 'function') return;
      try {
        if (this.roomManager.hasSocketMembership(socket.id)) {
          callback(failedAck('Already in a room'));
          return;
        }
        if (!data || typeof data.playerName !== 'string' || !data.playerName.trim()) {
          callback(failedAck('Invalid player name'));
          return;
        }
        if (!Object.values(GameMode).includes(data.gameMode)) {
          callback(failedAck('Invalid game mode'));
          return;
        }

        const result = this.roomManager.joinMatchmakingQueue(socket.id, data.playerName.trim(), data.gameMode);
        if ('error' in result) {
          callback(failedAck(result.error));
          return;
        }

        // Emit initial queue status to this player
        socket.emit('matchmaking:queue_status', {
          waiting: result.waiting,
          position: result.position,
          estimatedWaitMs: Math.max(0, (result.waiting - 1) * 2000),
        });

        callback({ success: true });
      } catch (err) {
        callback(failedAck('Failed to join queue'));
      }
    });

    socket.on('matchmaking:leave_queue', (callback) => {
      if (typeof callback !== 'function') return;
      try {
        const removed = this.roomManager.leaveMatchmakingQueue(socket.id);
        callback({ success: removed });
      } catch (err) {
        callback(failedAck('Failed to leave queue'));
      }
    });

    socket.on('disconnect', () => {
      this.untrackConnection(socket);
      this.socketRateLimits.delete(socket.id);
      this.feedback.releaseConnection(socket.id);
      this.roomManager.removeFromMatchmakingQueue(socket.id);
      this.handleLeave(socket, false);
    });
  }

  private getGameContext(socket: TypedSocket) {
    const found = this.roomManager.getPlayerRoom(socket.id);
    if (!found) {
      socket.emit('game:error', serverErrorPayload('Not in a room'));
      return null;
    }

    const engine = this.roomManager.getEngine(found.room.code);
    if (!engine) {
      socket.emit('game:error', serverErrorPayload('No game in progress'));
      return null;
    }

    // Track human activity for inactive room cleanup, and reset the AFK count:
    // any game input from the player proves they are at the table.
    if (!found.player.isBot) {
      this.roomManager.touchRoom(found.room.code);
      this.roomManager.clearAfkStrikes(found.room.code, found.player.id);
    }

    return { room: found.room, player: found.player, engine };
  }

  private handleSpectatorLeave(socket: TypedSocket): void {
    const result = this.roomManager.removeSpectator(socket.id);
    if (!result) return;

    socket.leave(result.roomCode);
    this.broadcastRoomUpdate(result.roomCode);
  }

  /**
   * A player socket is going away. `explicit` = the client sent `room:leave`;
   * otherwise the socket dropped (refresh, tab close, mobile backgrounding).
   *
   * - Lobby / finished game, explicit: seat removed immediately.
   * - Lobby / finished game, dropped: seat held for LOBBY_DISCONNECT_GRACE_MS.
   * - In-progress game, explicit: a bot takes the seat immediately.
   * - In-progress game, dropped: a bot takes the seat after DISCONNECT_BOT_REPLACE_MS.
   */
  private handleLeave(socket: TypedSocket, explicit: boolean): void {
    // Check if this was a spectator first
    const spectatorResult = this.roomManager.removeSpectator(socket.id);
    if (spectatorResult) {
      socket.leave(spectatorResult.roomCode);
      this.broadcastRoomUpdate(spectatorResult.roomCode);
      this.broadcastServerStats();
      return;
    }

    const found = this.roomManager.getPlayerRoom(socket.id);
    if (!found) return;

    const wasPublic = found.room.settings.isPublic;
    const roomCode = found.room.code;
    const playerId = found.player.id;
    const playerName = found.player.name;

    // Check if game is in progress and player is alive before leaving
    const engine = this.roomManager.getEngine(roomCode);
    const gamePlayer = engine?.game.getPlayer(playerId);
    const gameInProgress = this.roomManager.isGameInProgress(roomCode);
    const playerAlive = gamePlayer?.isAlive ?? false;

    socket.leave(roomCode);

    if (explicit) {
      console.log(`Player ${playerName} left room ${roomCode}`);
      const room = this.roomManager.leaveRoom(roomCode, playerId);
      if (room && gameInProgress && playerAlive) {
        this.handleBotReplacement(roomCode, playerId, 'left');
      }
      this.afterSeatChange(room, wasPublic);
      return;
    }

    console.log(`Player ${playerName} disconnected from room ${roomCode}`);
    // Grace expiry is broadcast via the room event listener.
    const outcome = this.roomManager.disconnectPlayer(roomCode, playerId);

    if (outcome?.kind === 'in_game' && gameInProgress && playerAlive) {
      this.roomManager.startDisconnectTimer(roomCode, playerId, () => {
        this.handleBotReplacement(roomCode, playerId, 'disconnect');
      });
    }
    this.afterSeatChange(outcome?.room ?? null, wasPublic);
  }

  /** Broadcast after a seat was vacated/marked disconnected (room may have been closed). */
  private afterSeatChange(room: { code: string; settings: { isPublic: boolean } } | null, wasPublic: boolean): void {
    if (room) {
      this.broadcastRoomUpdate(room.code);
      this.maybeBroadcastPublicRoomList(room, wasPublic);
    } else if (wasPublic) {
      // Room was deleted — still need to update browser
      this.broadcastPublicRoomList();
    }
    this.broadcastServerStats();
  }

  /** Turn timer auto-resolved one player's decision; replace them after repeated idling. */
  private handlePlayerTimeout(roomCode: string, playerId: string): void {
    if (this.roomManager.recordTurnTimeout(roomCode, playerId)) {
      this.handleBotReplacement(roomCode, playerId, 'afk');
    }
  }

  private handleBotReplacement(roomCode: string, playerId: string, reason: BotReplaceReason): void {
    const previousSocketId = this.roomManager.getRoom(roomCode)?.players.find(p => p.id === playerId)?.socketId;
    const replaced = this.roomManager.replaceWithBot(roomCode, playerId, reason);
    if (!replaced) return;
    console.log(`Player seat in room ${roomCode} handed to a bot (${reason})`);

    // An idle player is still connected: tell them, and detach their socket from the room.
    if (reason === 'afk' && previousSocketId) {
      this.io.to(previousSocketId).emit('room:removed', serverErrorPayload('You were idle too long, so a bot took your seat.'));
      this.io.sockets.sockets.get(previousSocketId)?.leave(roomCode);
    }

    // Ensure emote callback is wired (BotController may have been newly created)
    const bc = this.roomManager.getBotController(roomCode);
    if (bc) {
      this.wireBotEmoteCallback(roomCode, bc);
    }

    // Broadcast updated room and game state
    this.broadcastRoomUpdate(roomCode);
    const engine = this.roomManager.getEngine(roomCode);
    if (engine) {
      this.broadcastGameState(roomCode, engine.getFullState());
      // Trigger bot evaluation so the new bot acts if it's their turn
      bc?.onStateChange();
    }
  }

  private wireBotEmoteCallback(roomCode: string, botController: BotController): void {
    botController.setOnBotEmote((botId, botName, reactionId) => {
      this.io.to(roomCode).emit('reaction:fired', {
        playerId: botId,
        reactionId,
        timestamp: Date.now(),
      });
      const reaction = REACTIONS.find(r => r.id === reactionId);
      if (reaction) {
        const chatMsg = this.roomManager.addBotChatMessage(
          roomCode, botId, botName, `${reaction.emoji} ${reaction.label}`, reaction.id,
        );
        if (chatMsg && !('error' in chatMsg)) {
          this.io.to(roomCode).emit('chat:message', chatMsg);
        }
      }
    });
  }

  private broadcastRoomUpdate(roomCode: string): void {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;

    const spectators = this.roomManager.getSpectators(roomCode);
    this.io.to(roomCode).emit('room:updated', {
      // A Random bot's resolved personality and its emote traits are server-only.
      players: room.players.map(({
        socketId: _, sessionToken: __, resolvedPersonality: ___, emotiveness: ____, meanness: _____, ...rest
      }): ClientRoomPlayer => rest),
      hostId: room.hostId,
      settings: room.settings,
      lastWinnerId: room.lastWinnerId ?? null,
      spectators: spectators.map(({ socketId: _, ...rest }) => rest),
    });
  }

  private broadcastPublicRoomList(): void {
    this.io.to('browser').emit('browser:list', { rooms: this.roomManager.getPublicRooms() });
  }

  private maybeBroadcastPublicRoomList(room: { settings: { isPublic: boolean } }, wasPublic?: boolean): void {
    if (room.settings.isPublic || wasPublic) {
      this.broadcastPublicRoomList();
    }
  }

  private broadcastServerStats(): void {
    this.io.to('browser').emit('server:stats', {
      playersOnline: this.connectionsByIp.size,
      gamesInProgress: this.roomManager.getActiveGameCount(),
    });
  }

  private broadcastGameState(roomCode: string, state: GameState): void {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;

    // Send personalized state to each human player seated in this game
    // (players who joined after it finished wait in the lobby view instead)
    const seatedIds = new Set(state.players.map(p => p.id));
    const predictions = this.roomManager.predictions.forRoom(room.code);
    for (const player of room.players) {
      if (!player.connected || player.isBot || !seatedIds.has(player.id)) continue;
      const clientState = serializeForPlayer(state, player.id, room.players, predictions);
      this.io.to(player.socketId).emit('game:state', clientState);
    }

    // Send spectator view to each spectator
    const spectators = this.roomManager.getSpectators(roomCode);
    for (const spectator of spectators) {
      const spectatorState = serializeForSpectator(state, spectator.id, room.players, predictions);
      this.io.to(spectator.socketId).emit('game:state', spectatorState);
    }

    // Emit challenge reveal event if available
    const engine = this.roomManager.getEngine(roomCode);
    if (engine?.lastChallengeReveal) {
      this.io.to(roomCode).emit('game:challenge_reveal', engine.lastChallengeReveal);
      engine.lastChallengeReveal = null;
    }
  }
}
