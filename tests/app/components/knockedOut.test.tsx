/** What the table offers a player who has been knocked out. */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Character, GameMode, GameStatus, TurnPhase,
  type ClientGameState, type ClientPlayerState,
} from '@/shared/types';

vi.mock('@/app/hooks/useSocket', () => ({ getSocket: () => ({ emit: vi.fn(), on: vi.fn(), off: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { GameTable } from '@/app/components/game/GameTable';
import { ReactionBubble } from '@/app/components/game/ReactionBubble';
import { useGameStore } from '@/app/stores/gameStore';

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee'];

function player(i: number, isAlive = true): ClientPlayerState {
  const influence = { character: isAlive && i !== 0 ? null : Character.Duke, revealed: !isAlive };
  return { id: `p${i}`, name: NAMES[i], coins: 2, influences: [influence, { ...influence }], isAlive, seatIndex: i };
}

function state(over: Partial<ClientGameState> = {}): ClientGameState {
  return {
    roomCode: 'ABCD', status: GameStatus.InProgress,
    players: [player(0, false), player(1), player(2), player(3)],
    currentPlayerIndex: 1, turnPhase: TurnPhase.AwaitingAction, deckCount: 7, treasury: 40,
    pendingAction: null, pendingBlock: null, challengeState: null, influenceLossRequest: null,
    exchangeState: null, examineState: null, examineSelectionState: null, blockPassedPlayerIds: [],
    actionLog: [], timerExpiry: null, winnerId: null, turnNumber: 4, myId: 'p0',
    gameMode: GameMode.Classic, useInquisitor: false, treasuryReserve: 0,
    ...over,
  };
}

describe('reactions once you are out', () => {
  const pickers = (gameState: ClientGameState, isSpectator = false) => {
    const html = renderToStaticMarkup(
      <GameTable gameState={gameState} chatMessages={[]} onSendChat={() => {}} onSendReaction={() => {}}
        isHost={false} onRematch={() => {}} isSpectator={isSpectator} />,
    );
    return [...html.matchAll(/<button[^>]*aria-label="Send a reaction"[^>]*>/g)].map(m => / disabled=""/.test(m[0]));
  };

  it('keeps the header and table talk pickers live for a knocked-out player', () => {
    expect(pickers(state())).toEqual([false, false]);
  });

  it('leaves the picker off for a spectator who never had a seat', () => {
    expect(pickers(state({ myId: 'watcher' }), true)).toEqual([true]);
  });
});

describe('the reaction bubble at a knocked-out seat', () => {
  /** Server rendering reads zustand's initial state, so the scene goes there. */
  const bubble = (mutedPlayerIds: string[]) => {
    const initial = useGameStore.getInitialState();
    const before = { ...initial };
    Object.assign(initial, { mutedPlayerIds, activeReactions: new Map([['p0', { reactionId: 'gg', timestamp: 1 }]]) });
    try { return renderToStaticMarkup(<ReactionBubble playerId="p0" />); } finally { Object.assign(initial, before); }
  };

  it('shows the reaction, unless that player is muted', () => {
    expect(bubble([])).toContain('GG');
    expect(bubble(['p0'])).toBe('');
  });
});
