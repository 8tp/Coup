import { ActionType, TurnPhase, type Character, type ClientGameState, type LogEntry } from '@/shared/types';

/**
 * Why a player lost a card, read from the structured log (`LogEntry.msg`) and
 * the phase state. Pure and client-only: it reports what ActionResolver has
 * already decided and never decides anything itself.
 *
 * It reads the line that CAUSED each loss ("X has Duke. You must lose a
 * card."), not the `influenceLost` line that follows, because a player down to
 * one card is knocked out with no prompt and no `influenceLost` line at all.
 */
export type LossCause =
  | { readonly kind: 'coup'; readonly by: string | null }
  | { readonly kind: 'assassination'; readonly by: string | null }
  /** You challenged a claim, or a block, and it was true. */
  | { readonly kind: 'wrongChallenge' | 'wrongBlockChallenge'; readonly other: string; readonly character: Character }
  /** You claimed a character, or blocked with one, that you did not hold. */
  | { readonly kind: 'claimBluff' | 'blockBluff'; readonly by: string | null; readonly character: Character }
  /** Embezzle claims no Duke: you doubted that and were wrong, or you held one. */
  | { readonly kind: 'embezzleWrongChallenge'; readonly other: string; readonly character: Character }
  | { readonly kind: 'embezzleCaught'; readonly by: string | null; readonly character: Character };

/**
 * One turn that took both of your cards through one assassination: first your
 * mistake (a wrong challenge, or a Contessa bluff that was caught), then the
 * assassination itself.
 */
export type DoubleLoss =
  | { readonly via: 'wrongChallenge'; readonly other: string; readonly character: Character }
  | { readonly via: 'caughtBlock'; readonly by: string | null; readonly assassin: string | null; readonly character: Character };

export interface LossExplanation {
  readonly turnNumber: number;
  /** Every loss that turn, oldest first. */
  readonly causes: readonly LossCause[];
  /** Set when the causes are the two halves of one assassination: explain it once. */
  readonly double: DoubleLoss | null;
}

/** What this log line cost `playerId`, or null. */
export function lossCause(entry: LogEntry, playerId: string): LossCause | null {
  const { msg } = entry;
  if (!msg) return null; // A line from a server that predates structured logs.
  switch (msg.key) {
    case 'coup':
      return msg.params.target === playerId ? { kind: 'coup', by: msg.params.actor } : null;
    case 'assassinationPending':
    case 'assassinationLoss':
      return msg.params.target === playerId ? { kind: 'assassination', by: entry.actorId } : null;
    case 'challengeFailed':
      return msg.params.challenger === playerId
        ? { kind: 'wrongChallenge', other: msg.params.challenged, character: msg.params.character } : null;
    case 'blockChallengeFailed':
      return msg.params.challenger === playerId
        ? { kind: 'wrongBlockChallenge', other: msg.params.blocker, character: msg.params.character } : null;
    case 'challengeSucceeded':
      // The line is logged by the challenger, so `actorId` is who caught you.
      return msg.params.challenged === playerId
        ? { kind: 'claimBluff', by: entry.actorId, character: msg.params.character } : null;
    case 'blockChallengeSucceeded':
      return msg.params.blocker === playerId
        ? { kind: 'blockBluff', by: entry.actorId, character: msg.params.character } : null;
    case 'embezzleChallengeFailed':
      return msg.params.challenger === playerId
        ? { kind: 'embezzleWrongChallenge', other: msg.params.challenged, character: msg.params.character } : null;
    case 'embezzleChallengeSucceeded':
      return msg.params.challenged === playerId
        ? { kind: 'embezzleCaught', by: entry.actorId, character: msg.params.character } : null;
    default:
      return null;
  }
}

/**
 * The assassination that makes a first loss a double one. `assassin` is who
 * assassinated you this turn, or is about to: `undefined` when nobody is.
 */
function doubleLoss(causes: readonly LossCause[], assassin: string | null | undefined): DoubleLoss | null {
  if (assassin === undefined) return null;
  for (const cause of causes) {
    // The target's own wrong challenge gives up the block. A wrong challenge
    // of somebody else's claim cannot happen on this turn's assassination.
    if (cause.kind === 'wrongChallenge') return { via: 'wrongChallenge', other: cause.other, character: cause.character };
    if (cause.kind === 'blockBluff') return { via: 'caughtBlock', by: cause.by, assassin, character: cause.character };
  }
  return null;
}

function explain(causes: LossCause[], turnNumber: number, pendingAssassin?: string | null): LossExplanation | null {
  if (causes.length === 0) return null;
  const landed = causes.find(c => c.kind === 'assassination');
  const assassin = landed && landed.kind === 'assassination' ? landed.by : pendingAssassin;
  return { turnNumber, causes, double: doubleLoss(causes, assassin) };
}

/** The most recent turn in the log that cost `playerId` a card, explained. */
export function explainLastLoss(log: readonly LogEntry[], playerId: string): LossExplanation | null {
  for (let i = log.length - 1; i >= 0; i--) {
    if (!lossCause(log[i], playerId)) continue;
    const { turnNumber } = log[i];
    const causes = log
      .filter(e => e.turnNumber === turnNumber)
      .map(e => lossCause(e, playerId))
      .filter((c): c is LossCause => c !== null);
    return explain(causes, turnNumber);
  }
  return null;
}

/**
 * The loss you are being asked to pay right now. Your first card is on the
 * table and an assassination aimed at you is still pending: the second loss is
 * already certain (ActionResolver.chooseInfluenceLoss), so both are explained
 * at once instead of the second arriving as a surprise.
 */
export function explainPendingLoss(gameState: ClientGameState): LossExplanation | null {
  const { influenceLossRequest: request, pendingAction, myId, turnPhase, turnNumber } = gameState;
  if (turnPhase !== TurnPhase.AwaitingInfluenceLoss || request?.playerId !== myId) return null;
  const causes = gameState.actionLog
    .filter(e => e.turnNumber === turnNumber)
    .map(e => lossCause(e, myId))
    .filter((c): c is LossCause => c !== null);
  const assassinationToCome = pendingAction?.type === ActionType.Assassinate
    && pendingAction.targetId === myId
    && (request.reason === 'challenge_lost' || request.reason === 'challenge_failed_defense');
  return explain(causes, turnNumber, assassinationToCome ? pendingAction.actorId : undefined);
}
