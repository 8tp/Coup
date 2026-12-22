import { describe, expect, it } from 'vitest';
import { actionClaim, blockClaim, hiddenCount } from '@/app/utils/claimHints';
import { ActionType, Character, type ClientInfluence } from '@/shared/types';

const up = (character: Character): ClientInfluence => ({ character, revealed: true });
const down = (character: Character): ClientInfluence => ({ character, revealed: false });

const CLAIMS: [ActionType, Character, boolean][] = [
  [ActionType.Tax, Character.Duke, false],
  [ActionType.Assassinate, Character.Assassin, false],
  [ActionType.Steal, Character.Captain, false],
  [ActionType.Exchange, Character.Ambassador, false],
  [ActionType.Exchange, Character.Inquisitor, true],
  [ActionType.Examine, Character.Inquisitor, true],
];

describe('actionClaim', () => {
  it.each(CLAIMS)('%s claims %s (Inquisitor game: %s)', (action, character, inquisitor) => {
    const other = character === Character.Contessa ? Character.Duke : Character.Contessa;
    expect(actionClaim(action, [down(other), down(character)], inquisitor))
      .toEqual({ character, honest: true, absence: false });
    expect(actionClaim(action, [down(other), down(other)], inquisitor))
      .toEqual({ character, honest: false, absence: false });
    // The card you lost is face up. It backs no claim.
    expect(actionClaim(action, [up(character), down(other)], inquisitor)?.honest).toBe(false);
    expect(actionClaim(action, [up(character), down(character)], inquisitor)?.honest).toBe(true);
  });

  it.each([ActionType.Income, ActionType.ForeignAid, ActionType.Coup, ActionType.Convert])(
    '%s claims nothing, so it gets no mark', (action) => {
      expect(actionClaim(action, [down(Character.Duke), down(Character.Contessa)], false)).toBeNull();
      expect(actionClaim(action, [down(Character.Duke), down(Character.Contessa)], true)).toBeNull();
    });

  it('covers every action in the game', () => {
    const claiming = new Set([...CLAIMS.map(([a]) => a), ActionType.Embezzle]);
    for (const action of Object.values(ActionType)) {
      expect(actionClaim(action, [down(Character.Duke)], false) !== null, action).toBe(claiming.has(action));
    }
  });

  it('an Ambassador does not back an Exchange when the Inquisitor replaces it', () => {
    expect(actionClaim(ActionType.Exchange, [down(Character.Ambassador)], true)?.honest).toBe(false);
    expect(actionClaim(ActionType.Exchange, [down(Character.Inquisitor)], false)?.honest).toBe(false);
  });

  it('Embezzle is the other way round: honest without a face-down Duke', () => {
    const embezzle = (...hand: ClientInfluence[]) => actionClaim(ActionType.Embezzle, hand, false);
    expect(embezzle(down(Character.Captain), down(Character.Contessa)))
      .toEqual({ character: Character.Duke, honest: true, absence: true });
    expect(embezzle(down(Character.Captain), down(Character.Duke))?.honest).toBe(false);
    expect(embezzle(down(Character.Captain), up(Character.Duke))?.honest).toBe(true);
  });
});

describe('blockClaim', () => {
  it.each([Character.Duke, Character.Contessa, Character.Captain, Character.Ambassador, Character.Inquisitor])(
    'blocking with %s is honest only with it face down', (character) => {
      expect(blockClaim(character, [down(character)])).toEqual({ character, honest: true, absence: false });
      expect(blockClaim(character, [up(character)]).honest).toBe(false);
      expect(blockClaim(character, []).honest).toBe(false);
    });
});

it('hiddenCount counts face-down cards only', () => {
  expect(hiddenCount([up(Character.Duke), down(Character.Duke)])).toBe(1);
});
