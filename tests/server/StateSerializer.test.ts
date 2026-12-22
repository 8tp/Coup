import { describe, it, expect } from 'vitest';
import { serializeForPlayer, serializeForSpectator } from '@/server/StateSerializer';
import {
  GameState,
  GameMode,
  GameStatus,
  TurnPhase,
  Character,
  PlayerState,
  ExchangeState,
} from '@/shared/types';

function createMockGameState(overrides: Partial<GameState> = {}): GameState {
  const player1: PlayerState = {
    id: 'p1',
    name: 'Alice',
    coins: 5,
    influences: [
      { character: Character.Duke, revealed: false },
      { character: Character.Captain, revealed: false },
    ],
    isAlive: true,
    seatIndex: 0,
  };

  const player2: PlayerState = {
    id: 'p2',
    name: 'Bob',
    coins: 3,
    influences: [
      { character: Character.Assassin, revealed: false },
      { character: Character.Contessa, revealed: true },
    ],
    isAlive: true,
    seatIndex: 1,
  };

  const player3: PlayerState = {
    id: 'p3',
    name: 'Charlie',
    coins: 2,
    influences: [
      { character: Character.Ambassador, revealed: true },
      { character: Character.Duke, revealed: true },
    ],
    isAlive: false,
    seatIndex: 2,
  };

  return {
    roomCode: 'TEST01',
    status: GameStatus.InProgress,
    players: [player1, player2, player3],
    currentPlayerIndex: 0,
    turnPhase: TurnPhase.AwaitingAction,
    deck: [Character.Captain, Character.Assassin, Character.Ambassador],
    treasury: 40,
    pendingAction: null,
    pendingBlock: null,
    challengeState: null,
    influenceLossRequest: null,
    exchangeState: null,
    examineSelectionState: null,
    examineState: null,
    blockPassedPlayerIds: [],
    actionLog: [],
    timerExpiry: null,
    winnerId: null,
    turnNumber: 1,
    gameMode: GameMode.Classic,
    useInquisitor: false,
    treasuryReserve: 0,
    ...overrides,
  };
}

describe('StateSerializer', () => {
  describe('serializeForPlayer()', () => {
    it('hides other players unrevealed cards (character: null)', () => {
      const state = createMockGameState();
      const clientState = serializeForPlayer(state, 'p1');

      // p2's unrevealed card should be null
      const p2 = clientState.players.find(p => p.id === 'p2')!;
      expect(p2.influences[0].character).toBeNull(); // unrevealed, not ours
      expect(p2.influences[0].revealed).toBe(false);
    });

    it('shows own unrevealed cards', () => {
      const state = createMockGameState();
      const clientState = serializeForPlayer(state, 'p1');

      const p1 = clientState.players.find(p => p.id === 'p1')!;
      expect(p1.influences[0].character).toBe(Character.Duke);
      expect(p1.influences[1].character).toBe(Character.Captain);
    });

    it('shows all revealed cards for any player', () => {
      const state = createMockGameState();
      const clientState = serializeForPlayer(state, 'p1');

      // p2's revealed card should be visible
      const p2 = clientState.players.find(p => p.id === 'p2')!;
      expect(p2.influences[1].character).toBe(Character.Contessa);
      expect(p2.influences[1].revealed).toBe(true);

      // p3's revealed cards should be visible
      const p3 = clientState.players.find(p => p.id === 'p3')!;
      expect(p3.influences[0].character).toBe(Character.Ambassador);
      expect(p3.influences[1].character).toBe(Character.Duke);
    });

    it('shows revealed cards of eliminated players', () => {
      const state = createMockGameState();
      const clientState = serializeForPlayer(state, 'p1');

      const p3 = clientState.players.find(p => p.id === 'p3')!;
      expect(p3.isAlive).toBe(false);
      expect(p3.influences[0].character).toBe(Character.Ambassador);
      expect(p3.influences[1].character).toBe(Character.Duke);
    });

    it('only sends exchange state to the exchanging player', () => {
      const exchangeState: ExchangeState = {
        playerId: 'p1',
        drawnCards: [Character.Assassin, Character.Contessa],
      };
      const state = createMockGameState({
        exchangeState,
        turnPhase: TurnPhase.AwaitingExchange,
      });

      // p1 is the exchanging player - should see exchange state
      const clientStateP1 = serializeForPlayer(state, 'p1');
      expect(clientStateP1.exchangeState).not.toBeNull();
      expect(clientStateP1.exchangeState!.availableCards).toBeDefined();
      expect(clientStateP1.exchangeState!.keepCount).toBe(2); // p1 has 2 unrevealed

      // p2 is not the exchanging player - should not see exchange state
      const clientStateP2 = serializeForPlayer(state, 'p2');
      expect(clientStateP2.exchangeState).toBeNull();
    });

    it('exchange state includes correct available cards', () => {
      const exchangeState: ExchangeState = {
        playerId: 'p1',
        drawnCards: [Character.Assassin, Character.Contessa],
      };
      const state = createMockGameState({
        exchangeState,
        turnPhase: TurnPhase.AwaitingExchange,
      });

      const clientState = serializeForPlayer(state, 'p1');
      // p1 hidden cards: Duke, Captain + drawn: Assassin, Contessa
      expect(clientState.exchangeState!.availableCards).toEqual([
        Character.Duke,
        Character.Captain,
        Character.Assassin,
        Character.Contessa,
      ]);
    });

    it('deckCount is correct', () => {
      const state = createMockGameState();
      const clientState = serializeForPlayer(state, 'p1');
      expect(clientState.deckCount).toBe(3); // 3 cards in deck
    });

    it('deckCount does not expose actual deck cards', () => {
      const state = createMockGameState();
      const clientState = serializeForPlayer(state, 'p1');
      // ClientGameState should not have a 'deck' array
      expect((clientState as any).deck).toBeUndefined();
    });

    it('myId is set correctly', () => {
      const state = createMockGameState();
      const clientStateP1 = serializeForPlayer(state, 'p1');
      expect(clientStateP1.myId).toBe('p1');

      const clientStateP2 = serializeForPlayer(state, 'p2');
      expect(clientStateP2.myId).toBe('p2');
    });

    it('preserves other game state fields', () => {
      const state = createMockGameState({
        pendingAction: {
          type: 'Tax' as any,
          actorId: 'p1',
          claimedCharacter: Character.Duke,
        },
        turnNumber: 5,
        treasury: 40,
      });

      const clientState = serializeForPlayer(state, 'p1');
      expect(clientState.roomCode).toBe('TEST01');
      expect(clientState.status).toBe(GameStatus.InProgress);
      expect(clientState.currentPlayerIndex).toBe(0);
      expect(clientState.turnPhase).toBe(TurnPhase.AwaitingAction);
      expect(clientState.treasury).toBe(40);
      expect(clientState.pendingAction).toBeDefined();
      expect(clientState.turnNumber).toBe(5);
      expect(clientState.winnerId).toBeNull();
    });

    it('serializes challenge state correctly', () => {
      const state = createMockGameState({
        challengeState: {
          challengerId: 'p2',
          challengedPlayerId: 'p1',
          claimedCharacter: Character.Duke,
          passedPlayerIds: ['p1'],
        },
      });

      const clientState = serializeForPlayer(state, 'p1');
      expect(clientState.challengeState).not.toBeNull();
      expect(clientState.challengeState!.challengerId).toBe('p2');
      expect(clientState.challengeState!.challengedPlayerId).toBe('p1');
      expect(clientState.challengeState!.claimedCharacter).toBe(Character.Duke);
    });

    it('handles null exchange state', () => {
      const state = createMockGameState({ exchangeState: null });
      const clientState = serializeForPlayer(state, 'p1');
      expect(clientState.exchangeState).toBeNull();
    });

    it('strips wasBluff from action log during game', () => {
      const state = createMockGameState({
        actionLog: [
          { message: 'Alice claims Duke', eventType: 'claim_action', character: Character.Duke, turnNumber: 1, actorId: 'p1', actorName: 'Alice', timestamp: 0, wasBluff: true },
        ],
      });
      const clientState = serializeForPlayer(state, 'p2');
      expect(clientState.actionLog[0].wasBluff).toBeUndefined();
    });

    it('includes wasBluff in action log at game over', () => {
      const state = createMockGameState({
        turnPhase: TurnPhase.GameOver,
        winnerId: 'p1',
        actionLog: [
          { message: 'Alice claims Duke', eventType: 'claim_action', character: Character.Duke, turnNumber: 1, actorId: 'p1', actorName: 'Alice', timestamp: 0, wasBluff: true },
          { message: 'Bob blocks with Contessa', eventType: 'block', character: Character.Contessa, turnNumber: 1, actorId: 'p2', actorName: 'Bob', timestamp: 0, wasBluff: false },
        ],
      });
      const clientState = serializeForPlayer(state, 'p2');
      expect(clientState.actionLog[0].wasBluff).toBe(true);
      expect(clientState.actionLog[1].wasBluff).toBe(false);
    });

    it('reveals all cards at game over', () => {
      const state = createMockGameState({
        turnPhase: TurnPhase.GameOver,
        winnerId: 'p1',
      });
      const clientState = serializeForPlayer(state, 'p1');
      // p2's unrevealed card should now be visible
      const p2 = clientState.players.find(p => p.id === 'p2')!;
      expect(p2.influences[0].character).toBe(Character.Assassin);
    });
  });

  describe('serializeForSpectator()', () => {
    it('hides all unrevealed cards from spectator', () => {
      const state = createMockGameState();
      const clientState = serializeForSpectator(state, 'spec-1');

      // All unrevealed cards should be null
      const p1 = clientState.players.find(p => p.id === 'p1')!;
      expect(p1.influences[0].character).toBeNull();
      expect(p1.influences[1].character).toBeNull();

      const p2 = clientState.players.find(p => p.id === 'p2')!;
      expect(p2.influences[0].character).toBeNull();
    });

    it('shows revealed cards to spectator', () => {
      const state = createMockGameState();
      const clientState = serializeForSpectator(state, 'spec-1');

      const p2 = clientState.players.find(p => p.id === 'p2')!;
      expect(p2.influences[1].character).toBe(Character.Contessa);
      expect(p2.influences[1].revealed).toBe(true);
    });

    it('does not include exchange state for spectator', () => {
      const state = createMockGameState({
        exchangeState: { playerId: 'p1', drawnCards: [Character.Assassin] },
        turnPhase: TurnPhase.AwaitingExchange,
      });
      const clientState = serializeForSpectator(state, 'spec-1');
      expect(clientState.exchangeState).toBeNull();
    });

    it('does not include examine state for spectator', () => {
      const state = createMockGameState({
        examineState: { examinerId: 'p1', targetId: 'p2', revealedCard: Character.Assassin, influenceIndex: 0 },
        turnPhase: TurnPhase.AwaitingExamineDecision,
      });
      const clientState = serializeForSpectator(state, 'spec-1');
      expect(clientState.examineState).toBeNull();
    });

    it('shares the pending Examine selection without revealing a card', () => {
      const examineSelectionState = { examinerId: 'p1', targetId: 'p2' };
      const state = createMockGameState({
        examineSelectionState,
        turnPhase: TurnPhase.AwaitingExamineSelection,
      });

      expect(serializeForPlayer(state, 'p1').examineSelectionState).toEqual(examineSelectionState);
      expect(serializeForPlayer(state, 'p2').examineSelectionState).toEqual(examineSelectionState);
      expect(serializeForSpectator(state, 'spec-1').examineSelectionState).toEqual(examineSelectionState);
      expect(serializeForSpectator(state, 'spec-1').examineState).toBeNull();
    });

    it('myId is the spectator ID', () => {
      const state = createMockGameState();
      const clientState = serializeForSpectator(state, 'spec-123');
      expect(clientState.myId).toBe('spec-123');
    });

    it('strips wasBluff from log during game', () => {
      const state = createMockGameState({
        actionLog: [
          { message: 'Alice claims Duke', eventType: 'claim_action', character: Character.Duke, turnNumber: 1, actorId: 'p1', actorName: 'Alice', timestamp: 0, wasBluff: true },
        ],
      });
      const clientState = serializeForSpectator(state, 'spec-1');
      expect(clientState.actionLog[0].wasBluff).toBeUndefined();
    });

    it('reveals all cards and bluff data at game over', () => {
      const state = createMockGameState({
        turnPhase: TurnPhase.GameOver,
        winnerId: 'p1',
        actionLog: [
          { message: 'Alice claims Duke', eventType: 'claim_action', character: Character.Duke, turnNumber: 1, actorId: 'p1', actorName: 'Alice', timestamp: 0, wasBluff: true },
        ],
      });
      const clientState = serializeForSpectator(state, 'spec-1');

      // Cards revealed
      const p1 = clientState.players.find(p => p.id === 'p1')!;
      expect(p1.influences[0].character).toBe(Character.Duke);

      // Bluff data revealed
      expect(clientState.actionLog[0].wasBluff).toBe(true);
    });
  });
  /**
   * Final hands are shown on the game over screen, so the server sends every
   * card once the game is over. Before that, a card face down on the table must
   * never leave the server: not to an opponent, not to a spectator, and not to
   * a player who is already out and is watching the rest of the game.
   */
  describe('hidden cards across the whole game', () => {
    const phasesBeforeGameOver = Object.values(TurnPhase).filter(phase => phase !== TurnPhase.GameOver);

    const hiddenCharacters = (state: ReturnType<typeof serializeForPlayer>, ownerId: string) =>
      state.players
        .find(p => p.id === ownerId)!
        .influences.filter(inf => !inf.revealed)
        .map(inf => inf.character);

    it.each(phasesBeforeGameOver)('withholds opponents\' face-down cards from players during %s', (turnPhase) => {
      const state = createMockGameState({ turnPhase });
      const bob = serializeForPlayer(state, 'p2');
      expect(hiddenCharacters(bob, 'p1')).toEqual([null, null]);
      // Your own face-down cards are always yours to see.
      expect(hiddenCharacters(bob, 'p2')).toEqual([Character.Assassin]);
    });

    it.each(phasesBeforeGameOver)('withholds face-down cards from an eliminated player during %s', (turnPhase) => {
      const state = createMockGameState({ turnPhase });
      const charlie = serializeForPlayer(state, 'p3');
      expect(hiddenCharacters(charlie, 'p1')).toEqual([null, null]);
      expect(hiddenCharacters(charlie, 'p2')).toEqual([null]);
    });

    it.each(phasesBeforeGameOver)('withholds every face-down card from spectators during %s', (turnPhase) => {
      const state = createMockGameState({ turnPhase });
      const spectator = serializeForSpectator(state, 'spec-1');
      expect(hiddenCharacters(spectator, 'p1')).toEqual([null, null]);
      expect(hiddenCharacters(spectator, 'p2')).toEqual([null]);
    });

    it('withholds face-down cards when a finished game has not reached the game over phase', () => {
      const state = createMockGameState({ status: GameStatus.Finished, turnPhase: TurnPhase.ActionResolved, winnerId: 'p1' });
      expect(hiddenCharacters(serializeForPlayer(state, 'p2'), 'p1')).toEqual([null, null]);
      expect(hiddenCharacters(serializeForSpectator(state, 'spec-1'), 'p1')).toEqual([null, null]);
    });

    it('shows every final hand to every player and spectator at game over', () => {
      const state = createMockGameState({ status: GameStatus.Finished, turnPhase: TurnPhase.GameOver, winnerId: 'p1' });
      for (const view of [
        serializeForPlayer(state, 'p1'),
        serializeForPlayer(state, 'p2'),
        serializeForPlayer(state, 'p3'),
        serializeForSpectator(state, 'spec-1'),
      ]) {
        expect(hiddenCharacters(view, 'p1')).toEqual([Character.Duke, Character.Captain]);
        expect(hiddenCharacters(view, 'p2')).toEqual([Character.Assassin]);
        // Still not the deck: only its size.
        expect(view.deckCount).toBe(3);
        expect(view).not.toHaveProperty('deck');
      }
    });
  });

  describe('winner predictions', () => {
    const picks = [{ playerId: 'p3', targetId: 'p1' }, { playerId: 'p4', targetId: 'p2' }];

    it('sends each player only their own pick while the game runs', () => {
      const state = createMockGameState();
      const living = serializeForPlayer(state, 'p1', undefined, picks);
      expect(living.myPrediction).toBeUndefined();
      expect(living.predictions).toBeUndefined();
      // Nothing else in the payload gives a pick away either.
      expect(JSON.stringify(living)).toBe(JSON.stringify(serializeForPlayer(state, 'p1')));

      const out = serializeForPlayer(state, 'p3', undefined, picks);
      expect(out.myPrediction).toBe('p1');
      expect(JSON.stringify(out)).not.toContain('p4');
      expect(JSON.stringify(serializeForSpectator(state, 'spec-1', undefined, picks)))
        .toBe(JSON.stringify(serializeForSpectator(state, 'spec-1')));
    });

    it('reveals every pick to everyone once the game is over', () => {
      const state = createMockGameState({ turnPhase: TurnPhase.GameOver, status: GameStatus.Finished, winnerId: 'p1' });
      expect(serializeForPlayer(state, 'p1', undefined, picks).predictions).toEqual(picks);
      expect(serializeForPlayer(state, 'p3', undefined, picks).predictions).toEqual(picks);
      expect(serializeForSpectator(state, 'spec-1', undefined, picks).predictions).toEqual(picks);
    });
  });
});
