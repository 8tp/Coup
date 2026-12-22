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
import { WaitingView } from '@/app/components/game/WaitingView';
import { predictionResult } from '@/app/components/game/gameover/summary';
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

describe('the winner pick in the watching panel', () => {
  const panel = (over: Partial<ClientGameState>) =>
    renderToStaticMarkup(<WaitingView gameState={state(over)} onLeave={() => {}} onNewGame={() => {}} />);
  const offered = (html: string) => [...html.matchAll(/aria-label="Pick (\w+) to win"/g)].map(m => m[1]);

  it('offers the living players, and only to someone who is out', () => {
    expect(offered(panel({}))).toEqual(['Ben', 'Cy', 'Dee']);
    expect(offered(panel({ players: [player(0, false), player(1), player(2, false), player(3)] }))).toEqual(['Ben', 'Dee']);
    expect(panel({ players: [player(0), player(1), player(2), player(3)] })).toBe('');
    expect(panel({ turnPhase: TurnPhase.GameOver })).toBe('');
  });

  it('shows the pick once made, says so when it is knocked out, and always keeps the way out', () => {
    const made = panel({ myPrediction: 'p2' });
    expect(offered(made)).toEqual([]);
    expect(made).toContain('You picked <bdi>Cy</bdi> to win.');
    const out = panel({ myPrediction: 'p2', players: [player(0, false), player(1), player(2, false), player(3)] });
    expect(out).toContain('Your pick, <bdi>Cy</bdi>, is out.');
    for (const html of [panel({}), made, out]) expect(html).toContain('Leave table');
  });

  it('mentions hidden picks only when another person is at the table', () => {
    const bots = [1, 2, 3].map(i => ({ ...player(i), isBot: true }));
    expect(panel({})).toContain('You get one pick. It stays hidden until the game ends.');
    expect(panel({ players: [player(0, false), ...bots] })).not.toContain('hidden until');
    expect(panel({ players: [player(0, false), ...bots] })).toContain('New game');
  });
});

describe('predictions on the game over screen', () => {
  const over = (predictions: ClientGameState['predictions']) =>
    predictionResult(state({ turnPhase: TurnPhase.GameOver, winnerId: 'p1', predictions }));

  it('tells the reader whether they called it', () => {
    expect(over([{ playerId: 'p0', targetId: 'p1' }])).toEqual({ mine: { key: 'predictRight' }, right: null });
    expect(over([{ playerId: 'p0', targetId: 'p2' }]).mine).toEqual({ key: 'predictWrong', params: { name: { player: 'p2' } } });
  });

  it('lists everyone who was right, the reader first', () => {
    expect(over([{ playerId: 'p3', targetId: 'p1' }, { playerId: 'p0', targetId: 'p1' }]).right).toEqual(['p0', 'p3']);
    expect(over([{ playerId: 'p3', targetId: 'p2' }])).toEqual({ mine: null, right: [] });
  });

  it('says nothing when nobody picked', () => {
    expect(over([])).toEqual({ mine: null, right: null });
    expect(over(undefined)).toEqual({ mine: null, right: null });
  });
});
