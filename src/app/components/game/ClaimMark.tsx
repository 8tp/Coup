'use client';

import { characterName, useT } from '../../i18n';
import type { ClaimCheck } from '../../utils/claimHints';

/**
 * A small stamp on a claim button: the card is in your hand, or the claim is
 * a bluff (Settings > Table hints). The two differ by word and by shape, a
 * printed card against an empty outline, in the button's own ink: bluffing is
 * a normal move, so it never takes the danger colour or the hazard stripes.
 */
export function ClaimMark({ claim }: { claim: ClaimCheck }) {
  const t = useT();
  const label = !claim.honest
    ? t('game.claimMark.bluff')
    : claim.absence
      ? t('game.claimMark.holdsNone', { character: characterName(t, claim.character) })
      : t('game.claimMark.held');
  return (
    <span className="claim-hint" data-honest={claim.honest ? 'true' : 'false'}>
      <span className="claim-hint-card" aria-hidden="true" />
      {label}
    </span>
  );
}
