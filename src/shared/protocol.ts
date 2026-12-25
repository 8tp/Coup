import { FeedbackResponse, FeedbackSubmission } from './feedbackTypes';
import { ActionType, BotPersonality, ChallengeRevealEvent, Character, ChatMessage, ClientGameState, ClientRoomPlayer, ClientSpectator, Faction, GameMode, PublicRoomInfo, ReactionEvent, RoomOrigin, RoomSettings } from './types';
import type { Locale } from './i18n/locales';
import type { ServerErrorCode, ServerErrorParams } from './i18n/serverErrors';

/**
 * A server error or notice: the English `message` (kept for logs and older
 * clients) plus a stable `code` and its `params`, which clients render through
 * their `errors` catalog (docs/I18N.md).
 */
export interface ServerNotice {
  message: string;
  code?: ServerErrorCode;
  params?: ServerErrorParams;
}

/** Fields every acknowledgement carries when `success` is false. */
export interface AckError {
  error?: string;
  errorCode?: ServerErrorCode;
  errorParams?: ServerErrorParams;
}

// ─── Client → Server Events ───
export interface ClientToServerEvents {
  /**
   * `origin` only tags funnel metrics (quick play / practice); it does not change room behavior.
   * `locale`, here and on join and spectate, only feeds the per-game language counts in the metrics.
   */
  'room:create': (data: { playerName: string; isPublic?: boolean; origin?: RoomOrigin; locale?: Locale }, callback: (response: RoomResponse) => void) => void;
  'room:join': (data: { roomCode: string; playerName: string; locale?: Locale }, callback: (response: RoomResponse) => void) => void;
  'room:leave': () => void;
  'room:remove_player': (data: { playerId: string }, callback: (response: { success: boolean } & AckError) => void) => void;
  'room:remove_spectator': (data: { spectatorId: string }, callback: (response: { success: boolean } & AckError) => void) => void;
  'game:start': () => void;

  // Game actions
  'game:action': (data: { action: ActionType; targetId?: string }) => void;
  'game:challenge': () => void;
  'game:pass_challenge': () => void;
  'game:block': (data: { character: Character }) => void;
  'game:pass_block': () => void;
  'game:challenge_block': () => void;
  'game:pass_challenge_block': () => void;
  'game:choose_influence_loss': (data: { influenceIndex: number }) => void;
  'game:choose_exchange': (data: { keepIndices: number[] }) => void;

  // Reformation expansion
  'game:convert': (data: { targetId?: string }) => void;
  'game:embezzle': () => void;
  'game:choose_examine_influence': (data: { influenceIndex: number }) => void;
  'game:examine_decision': (data: { forceSwap: boolean }) => void;

  // Chat
  /**
   * `phraseId` marks one of `QUICK_PHRASES`: the server then stores that
   * phrase's English as `message` and passes the id on, so each reader
   * renders it in their own language. Older clients send `message` alone.
   */
  'chat:send': (data: { message: string; phraseId?: string }) => void;

  // Reactions
  'reaction:send': (data: { reactionId: string }) => void;

  // A knocked-out player's one pick for who wins
  'game:predict_winner': (data: { targetId: string }) => void;

  // Rematch
  'game:rematch': () => void;

  // Bots
  'bot:add': (data: { name: string; personality: BotPersonality }, callback: (response: { success: boolean; botId?: string } & AckError) => void) => void;
  'bot:add_many': (data: { bots: Array<{ name: string; personality: BotPersonality }> }, callback: (response: { success: boolean; botIds?: string[] } & AckError) => void) => void;
  'bot:remove': (data: { botId: string }, callback: (response: { success: boolean } & AckError) => void) => void;

  // Room settings
  'room:update_settings': (data: { settings: RoomSettings }, callback: (response: { success: boolean } & AckError) => void) => void;

  // Spectator
  'room:spectate': (data: { roomCode: string; playerName: string; locale?: Locale }, callback: (response: SpectateResponse) => void) => void;
  'room:stop_spectating': () => void;

  // Room browser
  'browser:subscribe': () => void;
  'browser:unsubscribe': () => void;

  // Feedback (works with or without a room; context is derived server-side)
  'feedback:send': (data: FeedbackSubmission, callback: (response: FeedbackResponse) => void) => void;

  // Reconnection
  'room:rejoin': (data: { roomCode: string; playerId: string; sessionToken?: string }, callback: (response: RoomResponse) => void) => void;

  // Matchmaking
  'matchmaking:join_queue': (data: { playerName: string; gameMode: GameMode; locale?: Locale }, callback: (response: { success: boolean } & AckError) => void) => void;
  'matchmaking:leave_queue': (callback: (response: { success: boolean } & AckError) => void) => void;
}

// ─── Server → Client Events ───
export interface ServerToClientEvents {
  'room:updated': (data: { players: ClientRoomPlayer[]; hostId: string; settings: RoomSettings; lastWinnerId?: string | null; spectators?: ClientSpectator[] }) => void;
  'room:error': (data: ServerNotice) => void;
  'room:removed': (data: ServerNotice) => void;
  'game:state': (state: ClientGameState) => void;
  'game:error': (data: ServerNotice) => void;
  'game:log': (data: { message: string }) => void;
  'chat:message': (data: ChatMessage) => void;
  'chat:history': (data: { messages: ChatMessage[] }) => void;
  'game:challenge_reveal': (data: ChallengeRevealEvent) => void;
  'game:rematch_to_lobby': () => void;
  'spectator:promoted': (data: { playerId: string; sessionToken: string }) => void;
  'reaction:fired': (data: ReactionEvent) => void;
  'browser:list': (data: { rooms: PublicRoomInfo[] }) => void;
  'server:stats': (data: { playersOnline: number; gamesInProgress: number }) => void;

  // Matchmaking
  'matchmaking:match_found': (data: { roomCode: string; playerId: string; sessionToken: string; gameMode: GameMode }) => void;
  'matchmaking:queue_status': (data: { waiting: number; position: number; estimatedWaitMs: number }) => void;
}

// ─── Response Types ───
export interface RoomResponse extends AckError {
  success: boolean;
  roomCode?: string;
  playerId?: string;
  sessionToken?: string;
}

export interface SpectateResponse extends AckError {
  success: boolean;
  roomCode?: string;
  spectatorId?: string;
}
