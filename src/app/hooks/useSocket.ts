'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerNotice, ServerToClientEvents } from '@/shared/protocol';
import { describeAckError, describeServerError } from '../i18n/serverErrors';
import { getT, resolvePreferredLocale } from '../i18n/runtime';
import type { BotPersonality, ChallengeRevealEvent, ChatMessage, ClientGameState, ClientRoomPlayer, ClientSpectator, GameMode, PublicRoomInfo, RoomOrigin, RoomSettings } from '@/shared/types';
import type { FeedbackResponse, FeedbackSubmission } from '@/shared/feedbackTypes';
import { FEEDBACK_ACK_TIMEOUT_MS } from '@/shared/constants';
import { useGameStore } from '../stores/gameStore';
import { useSettingsStore } from '../stores/settingsStore';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let globalSocket: TypedSocket | null = null;

const SOCKET_TIMEOUT_MS = 5000;
const PRACTICE_ROOM_KEY = 'coup_practice_room';

function withTimeout<T>(promise: Promise<T>, ms = SOCKET_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(getT()('errors.requestTimedOut'))), ms);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

export function getSocket(): TypedSocket {
  if (!globalSocket) {
    globalSocket = io({
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return globalSocket;
}

/**
 * The player's language, for the server's per-game counts only. Resolved the
 * way I18nBootstrap does it, not read from the active catalog, which is still
 * English while a translation downloads.
 */
function clientLocale() {
  return resolvePreferredLocale(useSettingsStore.getState().locale);
}

/**
 * Send a feedback note. A plain function (not part of the hook's listener
 * setup) so any component can call it without mounting useSocket again.
 * Resolves with the server's acknowledgement; never rejects.
 */
export function sendFeedback(submission: FeedbackSubmission): Promise<FeedbackResponse> {
  const socket = getSocket();
  if (!socket.connected) {
    return Promise.resolve({ success: false, error: 'server_error' });
  }
  return withTimeout(new Promise<FeedbackResponse>((resolve) => {
    socket.emit('feedback:send', submission, resolve);
  }), FEEDBACK_ACK_TIMEOUT_MS).catch((): FeedbackResponse => ({ success: false, error: 'server_error' }));
}

export function useSocket() {
  const socketRef = useRef<TypedSocket>(getSocket());
  const {
    setConnected,
    setRoomPlayers,
    setGameState,
    setError,
    addChatMessage,
    setChatHistory,
    setChallengeReveal,
    setPublicRooms,
    setReaction,
    setServerStats,
    roomCode,
    playerId,
  } = useGameStore();

  /** Matchmaking state */
  const [queueStatus, setQueueStatus] = useState<{ waiting: number; position: number; estimatedWaitMs: number } | null>(null);
  const [matchFound, setMatchFound] = useState<{ roomCode: string; playerId: string; sessionToken: string; gameMode: string } | null>(null);

  useEffect(() => {
    const socket = socketRef.current;
    const errorTimers: ReturnType<typeof setTimeout>[] = [];

    if (!socket.connected) {
      socket.connect();
    }

    // Use named handlers so cleanup only removes THIS component's listeners
    const onConnect = () => {
      setConnected(true);
      useGameStore.getState().setReconnecting(false);

      // Attempt rejoin if we have room data
      const storedRoom = sessionStorage.getItem('coup_room');
      const storedPlayer = sessionStorage.getItem('coup_player');
      const storedToken = sessionStorage.getItem('coup_session_token');
      const isSpectator = sessionStorage.getItem('coup_spectator') === 'true';
      if (storedRoom && storedPlayer) {
        if (isSpectator) {
          // Spectators re-spectate instead of attempting player rejoin
          const storedName = sessionStorage.getItem('coup_player_name') || getT()('home.defaultSpectatorName');
          socket.emit('room:spectate', {
            roomCode: storedRoom,
            playerName: storedName,
            locale: clientLocale(),
          }, (response) => {
            if (response.success && response.spectatorId) {
              sessionStorage.setItem('coup_player', response.spectatorId);
              useGameStore.getState().setSpectating(storedRoom, response.spectatorId);
            } else {
              sessionStorage.removeItem('coup_room');
              sessionStorage.removeItem('coup_player');
              sessionStorage.removeItem('coup_spectator');
              sessionStorage.removeItem(PRACTICE_ROOM_KEY);
              useGameStore.getState().clearRoom();
              useGameStore.getState().setGameState(null);
            }
          });
        } else {
          useGameStore.getState().setRejoinStatus('pending');
          socket.emit('room:rejoin', {
            roomCode: storedRoom,
            playerId: storedPlayer,
            sessionToken: storedToken ?? undefined,
          }, (response) => {
            if (response.success) {
              // Restore store state from sessionStorage after reconnection
              useGameStore.getState().setRoom(storedRoom, storedPlayer);
              useGameStore.getState().setRejoinStatus('idle');
            } else {
              useGameStore.getState().setRejoinStatus('failed');
              sessionStorage.removeItem('coup_room');
              sessionStorage.removeItem('coup_player');
              sessionStorage.removeItem('coup_session_token');
              sessionStorage.removeItem(PRACTICE_ROOM_KEY);
              useGameStore.getState().clearRoom();
              useGameStore.getState().setGameState(null);
            }
          });
        }
      }
    };

    const onDisconnect = () => {
      setConnected(false);
      useGameStore.getState().setReconnecting(true);
    };

    const onReconnectAttempt = () => {
      useGameStore.getState().setReconnecting(true);
    };

    const onReconnect = () => {
      useGameStore.getState().setReconnecting(false);
    };

    const onReconnectFailed = () => {
      useGameStore.getState().setReconnecting(false);
    };

    const onRoomUpdatedRaw = (data: { players: ClientRoomPlayer[]; hostId: string; settings: RoomSettings; lastWinnerId?: string | null; spectators?: ClientSpectator[] }) => {
      setRoomPlayers(data.players, data.hostId, data.settings, data.lastWinnerId, data.spectators);
    };

    const onGameState = (state: ClientGameState) => {
      setGameState(state);
    };

    // Server errors carry a code; show them in the reader's language (docs/I18N.md).
    const onGameError = (data: ServerNotice) => {
      // Never empty: setError releases a pending answer only on a truthy error (gameStore).
      setError(describeServerError(data) || describeServerError({ code: 'server_error' }));
      errorTimers.push(setTimeout(() => setError(null), 3000));
    };

    const onRoomError = (data: ServerNotice) => {
      // Never empty: setError releases a pending answer only on a truthy error (gameStore).
      setError(describeServerError(data) || describeServerError({ code: 'server_error' }));
      errorTimers.push(setTimeout(() => setError(null), 3000));
    };

    const onRoomRemoved = (data: ServerNotice) => {
      const message = describeServerError(data);
      sessionStorage.setItem('coup_removed_message', message);
      sessionStorage.removeItem('coup_room');
      sessionStorage.removeItem('coup_player');
      sessionStorage.removeItem('coup_session_token');
      sessionStorage.removeItem('coup_spectator');
      sessionStorage.removeItem('coup_player_name');
      sessionStorage.removeItem(PRACTICE_ROOM_KEY);
      useGameStore.getState().clearRoom();
      setError(message);
      window.location.assign('/');
    };

    const onChatMessage = (data: ChatMessage) => {
      addChatMessage(data);
    };

    const onChatHistory = (data: { messages: ChatMessage[] }) => {
      setChatHistory(data.messages);
    };

    const onRematchToLobby = () => {
      setGameState(null);
    };

    const onSpectatorPromoted = (data: { playerId: string; sessionToken: string }) => {
      // Spectator has been promoted to a player in the lobby
      const storedRoom = sessionStorage.getItem('coup_room');
      if (storedRoom) {
        sessionStorage.setItem('coup_player', data.playerId);
        sessionStorage.setItem('coup_session_token', data.sessionToken);
        sessionStorage.removeItem('coup_spectator');
        sessionStorage.removeItem('coup_player_name');
        sessionStorage.removeItem(PRACTICE_ROOM_KEY);
        useGameStore.getState().setRoom(storedRoom, data.playerId);
        setGameState(null);
      }
    };

    const onChallengeReveal = (data: ChallengeRevealEvent) => {
      setChallengeReveal(data);
    };

    const onBrowserList = (data: { rooms: PublicRoomInfo[] }) => {
      setPublicRooms(data.rooms);
    };

    const onReactionFired = (data: { playerId: string; reactionId: string; timestamp: number }) => {
      setReaction(data.playerId, data.reactionId, data.timestamp);
    };

    const onServerStats = (data: { playersOnline: number; gamesInProgress: number }) => {
      setServerStats(data.playersOnline, data.gamesInProgress);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.io.on('reconnect', onReconnect);
    socket.io.on('reconnect_failed', onReconnectFailed);
    socket.on('room:updated', onRoomUpdatedRaw);
    socket.on('game:state', onGameState);
    socket.on('game:error', onGameError);
    socket.on('room:error', onRoomError);
    socket.on('room:removed', onRoomRemoved);
    socket.on('chat:message', onChatMessage);
    socket.on('chat:history', onChatHistory);
    socket.on('game:rematch_to_lobby', onRematchToLobby);
    socket.on('spectator:promoted', onSpectatorPromoted);
    socket.on('game:challenge_reveal', onChallengeReveal);
    socket.on('browser:list', onBrowserList);
    socket.on('reaction:fired', onReactionFired);
    socket.on('server:stats', onServerStats);

    // Matchmaking listeners
    const onQueueStatus = (data: { waiting: number; position: number; estimatedWaitMs: number }) => {
      setQueueStatus(data);
    };
    const onMatchFound = (data: { roomCode: string; playerId: string; sessionToken: string; gameMode: string }) => {
      setMatchFound(data);
    };

    socket.on('matchmaking:queue_status', onQueueStatus);
    socket.on('matchmaking:match_found', onMatchFound);

    return () => {
      errorTimers.forEach(clearTimeout);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.io.off('reconnect', onReconnect);
      socket.io.off('reconnect_failed', onReconnectFailed);
      socket.off('room:updated', onRoomUpdatedRaw);
      socket.off('game:state', onGameState);
      socket.off('game:error', onGameError);
      socket.off('room:error', onRoomError);
      socket.off('room:removed', onRoomRemoved);
      socket.off('chat:message', onChatMessage);
      socket.off('chat:history', onChatHistory);
      socket.off('game:rematch_to_lobby', onRematchToLobby);
      socket.off('spectator:promoted', onSpectatorPromoted);
      socket.off('game:challenge_reveal', onChallengeReveal);
      socket.off('browser:list', onBrowserList);
      socket.off('reaction:fired', onReactionFired);
      socket.off('server:stats', onServerStats);
      socket.off('matchmaking:queue_status', onQueueStatus);
      socket.off('matchmaking:match_found', onMatchFound);
    };
  }, [setConnected, setRoomPlayers, setGameState, setError, addChatMessage, setChatHistory, setChallengeReveal, setPublicRooms, setReaction, setServerStats]);

  const createRoom = useCallback((playerName: string, isPublic?: boolean, origin?: RoomOrigin): Promise<{ roomCode: string; playerId: string }> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('room:create', { playerName, isPublic, origin, locale: clientLocale() }, (response) => {
        if (response.success && response.roomCode && response.playerId) {
          sessionStorage.removeItem(PRACTICE_ROOM_KEY);
          sessionStorage.setItem('coup_room', response.roomCode);
          sessionStorage.setItem('coup_player', response.playerId);
          if (response.sessionToken) {
            sessionStorage.setItem('coup_session_token', response.sessionToken);
          }
          resolve({ roomCode: response.roomCode, playerId: response.playerId });
        } else {
          reject(new Error(describeAckError(response, getT()('errors.createRoomFailed'))));
        }
      });
    }));
  }, []);

  const joinRoom = useCallback((roomCode: string, playerName: string): Promise<{ roomCode: string; playerId: string }> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('room:join', { roomCode, playerName, locale: clientLocale() }, (response) => {
        if (response.success && response.roomCode && response.playerId) {
          sessionStorage.removeItem(PRACTICE_ROOM_KEY);
          sessionStorage.setItem('coup_room', response.roomCode);
          sessionStorage.setItem('coup_player', response.playerId);
          if (response.sessionToken) {
            sessionStorage.setItem('coup_session_token', response.sessionToken);
          }
          resolve({ roomCode: response.roomCode, playerId: response.playerId });
        } else {
          reject(new Error(describeAckError(response, getT()('errors.joinRoomFailed'))));
        }
      });
    }));
  }, []);

  const startGame = useCallback(() => {
    socketRef.current.emit('game:start');
  }, []);

  const leaveRoom = useCallback(() => {
    socketRef.current.emit('room:leave');
    sessionStorage.removeItem('coup_room');
    sessionStorage.removeItem('coup_player');
    sessionStorage.removeItem('coup_session_token');
    sessionStorage.removeItem(PRACTICE_ROOM_KEY);
  }, []);

  /** `phraseId` sends one of `QUICK_PHRASES` by id; `message` is then its English. */
  const sendChat = useCallback((message: string, phraseId?: string) => {
    socketRef.current.emit('chat:send', phraseId ? { message, phraseId } : { message });
  }, []);

  const rematch = useCallback(() => {
    socketRef.current.emit('game:rematch');
  }, []);

  const addBot = useCallback((name: string, personality: BotPersonality): Promise<string> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('bot:add', { name, personality }, (response) => {
        if (response.success && response.botId) {
          resolve(response.botId);
        } else {
          reject(new Error(describeAckError(response, getT()('errors.addBotFailed'))));
        }
      });
    }));
  }, []);

  const addBots = useCallback((bots: Array<{ name: string; personality: BotPersonality }>): Promise<string[]> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('bot:add_many', { bots }, (response) => {
        if (response.success && response.botIds) {
          resolve(response.botIds);
        } else {
          reject(new Error(describeAckError(response, getT()('errors.addBotsFailed'))));
        }
      });
    }));
  }, []);

  const updateRoomSettings = useCallback((settings: RoomSettings): Promise<void> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('room:update_settings', { settings }, (response) => {
        if (response.success) {
          resolve();
        } else {
          reject(new Error(describeAckError(response, getT()('errors.updateSettingsFailed'))));
        }
      });
    }));
  }, []);

  const removeBot = useCallback((botId: string): Promise<void> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('bot:remove', { botId }, (response) => {
        if (response.success) {
          resolve();
        } else {
          reject(new Error(describeAckError(response, getT()('errors.removeBotFailed'))));
        }
      });
    }));
  }, []);

  const removePlayer = useCallback((targetPlayerId: string): Promise<void> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('room:remove_player', { playerId: targetPlayerId }, (response) => {
        if (response.success) {
          resolve();
        } else {
          reject(new Error(describeAckError(response, getT()('errors.removePlayerFailed'))));
        }
      });
    }));
  }, []);

  const removeSpectator = useCallback((spectatorId: string): Promise<void> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('room:remove_spectator', { spectatorId }, (response) => {
        if (response.success) {
          resolve();
        } else {
          reject(new Error(describeAckError(response, getT()('errors.removeSpectatorFailed'))));
        }
      });
    }));
  }, []);

  const sendReaction = useCallback((reactionId: string) => {
    socketRef.current.emit('reaction:send', { reactionId });
  }, []);

  const spectateRoom = useCallback((roomCode: string, playerName: string): Promise<{ roomCode: string; spectatorId: string }> => {
    return withTimeout(new Promise((resolve, reject) => {
      socketRef.current.emit('room:spectate', { roomCode, playerName, locale: clientLocale() }, (response) => {
        if (response.success && response.roomCode && response.spectatorId) {
          sessionStorage.removeItem(PRACTICE_ROOM_KEY);
          sessionStorage.setItem('coup_room', response.roomCode);
          sessionStorage.setItem('coup_player', response.spectatorId);
          sessionStorage.setItem('coup_spectator', 'true');
          sessionStorage.setItem('coup_player_name', playerName);
          resolve({ roomCode: response.roomCode, spectatorId: response.spectatorId });
        } else {
          reject(new Error(describeAckError(response, getT()('errors.spectateFailed'))));
        }
      });
    }));
  }, []);

  const stopSpectating = useCallback(() => {
    socketRef.current.emit('room:stop_spectating');
    sessionStorage.removeItem('coup_room');
    sessionStorage.removeItem('coup_player');
    sessionStorage.removeItem('coup_spectator');
    sessionStorage.removeItem(PRACTICE_ROOM_KEY);
  }, []);

  const subscribeToBrowser = useCallback(() => {
    socketRef.current.emit('browser:subscribe');
  }, []);

  const unsubscribeFromBrowser = useCallback(() => {
    socketRef.current.emit('browser:unsubscribe');
  }, []);

  // Matchmaking functions
  const joinMatchmakingQueue = useCallback((playerName: string, gameMode: GameMode): Promise<{ success: boolean }> => {
    return withTimeout(new Promise<{ success: boolean }>((resolve, reject) => {
      socketRef.current.emit('matchmaking:join_queue', { playerName, gameMode, locale: clientLocale() }, (response) => {
        if (response.success) {
          resolve({ success: true });
        } else {
          reject(new Error(response.error || getT()('errors.join_queue_failed')));
        }
      });
    })).catch((err: Error): { success: boolean } => {
      setError?.(err.message);
      return { success: false };
    });
  }, [setError]);

  const leaveMatchmakingQueue = useCallback((): Promise<{ success: boolean }> => {
    return withTimeout(new Promise<{ success: boolean }>((resolve, reject) => {
      socketRef.current.emit('matchmaking:leave_queue', (response) => {
        if (response.success) {
          resolve({ success: true });
        } else {
          reject(new Error(response.error || getT()('errors.leave_queue_failed')));
        }
      });
    })).catch((err: Error): { success: boolean } => {
      setError?.(err.message);
      return { success: false };
    });
  }, [setError]);

  const clearMatchFound = useCallback((): void => {
    setMatchFound(null);
  }, []);

  return {
    socket: socketRef.current,
    createRoom,
    joinRoom,
    startGame,
    leaveRoom,
    sendChat,
    sendReaction,
    rematch,
    addBot,
    addBots,
    removeBot,
    removePlayer,
    removeSpectator,
    updateRoomSettings,
    spectateRoom,
    stopSpectating,
    subscribeToBrowser,
    unsubscribeFromBrowser,
    sendFeedback,
    joinMatchmakingQueue,
    leaveMatchmakingQueue,
    queueStatus,
    matchFound,
    clearMatchFound,
  };
}
