import { afterEach, describe, expect, it } from 'vitest';
import { doubleLossRisk } from '@/app/utils/claimHints';
import { explainLastLoss, explainPendingLoss, lossCause } from '@/app/utils/lossReason';
import { GameEngine } from '@/engine/GameEngine';
import { serializeForPlayer } from '@/server/StateSerializer';
import { ActionType, Character, GameMode, TurnPhase, type LogEntry } from '@/shared/types';

/**
 * Every case plays the real engine and reads the state Tom's client would get,
 * so a change to the rules or to the log lines shows up here.
 * Ann acts first, Tom is the player who loses cards, Bea watches.
 */
const { Duke, Assassin, Captain, Contessa, Ambassador } = Character;
let engine: GameEngine;

interface Table { ann?: Character[]; tom?: Character[]; bea?: Character[]; coins?: number; tomLost?: boolean; first?: 'ann' | 'tom'; reformation?: boolean }

function deal({ ann = [Duke, Assassin], tom = [Captain, Ambassador], bea = [Captain, Ambassador], coins = 7, tomLost = false, first = 'ann', reformation = false }: Table = {}) {
  engine = new GameEngine('LOSS', 15_000, 0);
  engine.startGame(
    [{ id: 'ann', name: 'Ann' }, { id: 'tom', name: 'Tom' }, { id: 'bea', name: 'Bea' }],
    { gameMode: reformation ? GameMode.Reformation : GameMode.Classic, useInquisitor: false },
  );
  const g = engine.game;
  Object.entries({ ann, tom, bea }).forEach(([id, hand]) => {
    const player = g.getPlayer(id)!;
    player.influences = hand.map(character => ({ character, revealed: false }));
    player.coins = coins;
  });
  if (tomLost) g.getPlayer('tom')!.influences[0].revealed = true;
  g.currentPlayerIndex = g.players.findIndex(p => p.id === first);
  g.turnPhase = TurnPhase.AwaitingAction;
}

const ok = (error: string | null) => expect(error).toBeNull();
const view = (id = 'tom') => serializeForPlayer(engine.getFullState(), id);
const last = (id = 'tom') => explainLastLoss(view(id).actionLog, id);
const pending = (id = 'tom') => explainPendingLoss(view(id));
const hidden = (id = 'tom') => engine.game.getPlayer(id)!.aliveInfluenceCount;

function lose(id = 'tom') {
  const index = engine.game.getPlayer(id)!.influences.findIndex(i => !i.revealed);
  ok(engine.handleChooseInfluenceLoss(id, index));
}

afterEach(() => engine?.destroy());

describe('one cause at a time', () => {
  it('a Coup', () => {
    deal();
    ok(engine.handleAction('ann', ActionType.Coup, 'tom'));
    expect(pending()).toMatchObject({ causes: [{ kind: 'coup', by: 'ann' }], double: null });
    lose();
    expect(last()).toMatchObject({ causes: [{ kind: 'coup', by: 'ann' }], double: null });
  });

  it('an assassination nobody stopped', () => {
    deal();
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    ok(engine.handlePassChallenge('tom'));
    ok(engine.handlePassChallenge('bea'));
    ok(engine.handlePassBlock('tom'));
    expect(pending()).toMatchObject({ causes: [{ kind: 'assassination', by: 'ann' }], double: null });
    lose();
    expect(last()).toMatchObject({ causes: [{ kind: 'assassination', by: 'ann' }], double: null });
  });

  it('a challenge of a true claim', () => {
    deal();
    ok(engine.handleAction('ann', ActionType.Tax));
    ok(engine.handleChallenge('tom'));
    expect(pending()).toMatchObject({ causes: [{ kind: 'wrongChallenge', other: 'ann', character: Duke }], double: null });
    lose();
    expect(last()?.causes).toEqual([{ kind: 'wrongChallenge', other: 'ann', character: Duke }]);
  });

  it('a claim that was caught as a bluff', () => {
    deal({ first: 'tom' });
    ok(engine.handleAction('tom', ActionType.Tax));
    ok(engine.handleChallenge('bea'));
    expect(pending()?.causes).toEqual([{ kind: 'claimBluff', by: 'bea', character: Duke }]);
  });

  it('a block that was caught as a bluff', () => {
    deal();
    ok(engine.handleAction('ann', ActionType.ForeignAid));
    ok(engine.handleBlock('tom', Duke));
    ok(engine.handleChallengeBlock('ann'));
    expect(pending()).toMatchObject({ causes: [{ kind: 'blockBluff', by: 'ann', character: Duke }], double: null });
  });

  it('a challenge of a true block', () => {
    deal({ first: 'tom' });
    ok(engine.handleAction('tom', ActionType.ForeignAid));
    ok(engine.handleBlock('ann', Duke));
    ok(engine.handleChallengeBlock('tom'));
    expect(pending()?.causes).toEqual([{ kind: 'wrongBlockChallenge', other: 'ann', character: Duke }]);
  });

  it('Embezzle: caught holding the Duke', () => {
    deal({ first: 'tom', tom: [Duke, Captain], reformation: true });
    engine.game.treasuryReserve = 2;
    ok(engine.handleAction('tom', ActionType.Embezzle));
    ok(engine.handleChallenge('ann'));
    expect(last()?.causes).toEqual([{ kind: 'embezzleCaught', by: 'ann', character: Duke }]);
  });

  it('Embezzle: a wrong challenge of a player without the Duke', () => {
    deal({ ann: [Captain, Assassin], reformation: true });
    engine.game.treasuryReserve = 2;
    ok(engine.handleAction('ann', ActionType.Embezzle));
    ok(engine.handleChallenge('tom'));
    expect(last()?.causes).toEqual([{ kind: 'embezzleWrongChallenge', other: 'ann', character: Duke }]);
  });
});

describe('the double loss: one assassination, both cards', () => {
  it('a wrong challenge of the Assassin explains both losses, from the first prompt to the end', () => {
    deal();
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    expect(doubleLossRisk(view())).toBe('both');
    ok(engine.handleChallenge('tom'));

    const both = { via: 'wrongChallenge', other: 'ann', character: Assassin };
    expect(pending()?.double).toEqual(both); // before the first card is chosen
    lose();
    expect(hidden()).toBe(1);
    expect(engine.game.turnPhase).toBe(TurnPhase.AwaitingInfluenceLoss);
    expect(pending()?.double).toEqual(both); // and on the second prompt
    lose();
    expect(hidden()).toBe(0);
    expect(last()).toMatchObject({ causes: [{ kind: 'wrongChallenge' }, { kind: 'assassination', by: 'ann' }], double: both });
  });

  it('a caught Contessa bluff explains both losses, and names who caught it', () => {
    deal();
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    ok(engine.handlePassChallenge('tom'));
    ok(engine.handlePassChallenge('bea'));
    expect(doubleLossRisk(view())).toBe('block');
    ok(engine.handleBlock('tom', Contessa));
    expect(doubleLossRisk(view())).toBeNull(); // too late to warn
    ok(engine.handleChallengeBlock('ann'));

    const both = { via: 'caughtBlock', by: 'ann', assassin: 'ann', character: Contessa };
    expect(pending()?.double).toEqual(both);
    lose();
    expect(pending()?.double).toEqual(both);
    lose();
    expect(hidden()).toBe(0);
    expect(last()?.double).toEqual(both);
  });

  it('a bystander who wrongly challenges the Assassin loses one card, not two', () => {
    deal();
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    ok(engine.handleChallenge('bea'));
    expect(pending('bea')).toMatchObject({ causes: [{ kind: 'wrongChallenge' }], double: null });
    expect(pending('tom')).toBeNull();
  });
});

describe('knocked out with one card: explained even when no prompt opens', () => {
  it('by a Coup, which does ask first, even for the last card', () => {
    deal({ tomLost: true });
    ok(engine.handleAction('ann', ActionType.Coup, 'tom'));
    expect(pending()?.causes).toEqual([{ kind: 'coup', by: 'ann' }]);
    lose();
    expect(hidden()).toBe(0);
    expect(last()).toMatchObject({ causes: [{ kind: 'coup', by: 'ann' }], double: null });
  });

  it('by an assassination', () => {
    deal({ tomLost: true });
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    ok(engine.handlePassChallenge('tom'));
    ok(engine.handlePassChallenge('bea'));
    ok(engine.handlePassBlock('tom'));
    expect(hidden()).toBe(0);
    expect(last()).toMatchObject({ causes: [{ kind: 'assassination', by: 'ann' }], double: null });
  });

  it('by a wrong challenge of the Assassin: one card, so one reason', () => {
    deal({ tomLost: true });
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    expect(doubleLossRisk(view())).toBeNull();
    ok(engine.handleChallenge('tom'));
    expect(hidden()).toBe(0);
    expect(last()).toMatchObject({ causes: [{ kind: 'wrongChallenge', other: 'ann' }], double: null });
  });

  it('by a caught Contessa bluff', () => {
    deal({ tomLost: true });
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    ok(engine.handleBlock('tom', Contessa));
    ok(engine.handlePassChallenge('bea'));
    ok(engine.handleChallengeBlock('ann'));
    expect(hidden()).toBe(0);
    expect(last()).toMatchObject({ causes: [{ kind: 'blockBluff', by: 'ann', character: Contessa }], double: null });
  });
});

describe('the warning before you answer', () => {
  it('with a Contessa in hand, only the challenge is a risk', () => {
    deal({ tom: [Contessa, Captain] });
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    expect(doubleLossRisk(view())).toBe('challenge');
    ok(engine.handlePassChallenge('tom'));
    ok(engine.handlePassChallenge('bea'));
    expect(doubleLossRisk(view())).toBeNull();
  });

  it('is for the target of an Assassinate only', () => {
    deal({ ann: [Captain, Assassin] });
    ok(engine.handleAction('ann', ActionType.Assassinate, 'tom'));
    expect(doubleLossRisk(view('bea'))).toBeNull();
    expect(doubleLossRisk(view('ann'))).toBeNull();
    engine.destroy();
    deal({ ann: [Captain, Assassin] });
    ok(engine.handleAction('ann', ActionType.Steal, 'tom'));
    expect(doubleLossRisk(view())).toBeNull();
  });
});

describe('reading the log', () => {
  it('explains the latest losing turn and ignores what other players lost', () => {
    deal({ coins: 10 });
    ok(engine.handleAction('ann', ActionType.Coup, 'tom'));
    lose();
    ok(engine.handleAction('tom', ActionType.Coup, 'bea'));
    lose('bea');
    expect(last('tom')).toMatchObject({ turnNumber: 1, causes: [{ kind: 'coup', by: 'ann' }] });
    expect(last('bea')?.causes).toEqual([{ kind: 'coup', by: 'tom' }]);
    expect(last('ann')).toBeNull();
  });

  it('skips lines without a structured message', () => {
    const old = { message: 'Ann launches a Coup against Tom.', turnNumber: 1 } as unknown as LogEntry;
    expect(lossCause(old, 'tom')).toBeNull();
    expect(explainLastLoss([old], 'tom')).toBeNull();
  });
});
