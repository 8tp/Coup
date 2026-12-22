import { ACTION_DEFINITIONS } from '@/shared/constants';
import { ActionType, Character, TurnPhase, type ClientGameState, type ClientInfluence } from '@/shared/types';

/**
 * What the reader's own hand says about a claim they are about to make.
 * Pure: it reads only the cards the reader already sees, and only for hints.
 * The server decides every challenge (docs: CLAUDE.md, "Server-Authoritative").
 */
export interface ClaimCheck {
  /** The character the claim is about. */
  readonly character: Character;
  /** The claim is true of your face-down cards right now. */
  readonly honest: boolean;
  /** Embezzle: the claim is that you do NOT hold the character. */
  readonly absence: boolean;
}

/** Whether you hold `character` face down. A lost card proves nothing. */
export function holdsCharacter(influences: readonly ClientInfluence[], character: Character): boolean {
  return influences.some(inf => !inf.revealed && inf.character === character);
}

export function hiddenCount(influences: readonly ClientInfluence[]): number {
  return influences.filter(inf => !inf.revealed).length;
}

/** The claim an action makes, or null for one that claims nothing (Income, Foreign Aid, Coup, Convert). */
export function actionClaim(
  action: ActionType,
  influences: readonly ClientInfluence[],
  useInquisitor: boolean,
): ClaimCheck | null {
  if (action === ActionType.Embezzle) {
    return { character: Character.Duke, honest: !holdsCharacter(influences, Character.Duke), absence: true };
  }
  const character = action === ActionType.Exchange && useInquisitor
    ? Character.Inquisitor
    : ACTION_DEFINITIONS[action].claimedCharacter;
  if (!character) return null;
  return { character, honest: holdsCharacter(influences, character), absence: false };
}

/** The claim a block makes: you hold the character you block with. */
export function blockClaim(character: Character, influences: readonly ClientInfluence[]): ClaimCheck {
  return { character, honest: holdsCharacter(influences, character), absence: false };
}

/**
 * How the target of an Assassinate can lose both cards at once.
 *
 *   both       a wrong challenge or a caught Contessa bluff would do it
 *   challenge  only a wrong challenge would: you hold the Contessa
 *   block      only a caught Contessa bluff would: the challenge is behind you
 *
 * The rule (ActionResolver): a target who challenges a real Assassin loses a
 * card and gives up the block, and a target caught bluffing Contessa loses a
 * card and the block. Either way the assassination then takes another. With
 * one card left there is no second card to lose, so there is no warning.
 */
export type DoubleLossRisk = 'both' | 'challenge' | 'block';

export function doubleLossRisk(gameState: ClientGameState): DoubleLossRisk | null {
  const { pendingAction, turnPhase, myId } = gameState;
  if (pendingAction?.type !== ActionType.Assassinate || pendingAction.targetId !== myId) return null;
  if (pendingAction.declaredBlock) return null;
  const me = gameState.players.find(p => p.id === myId);
  if (!me?.isAlive || hiddenCount(me.influences) < 2) return null;

  const blockIsBluff = !holdsCharacter(me.influences, Character.Contessa);
  const canChallenge = turnPhase === TurnPhase.AwaitingActionChallenge
    && !gameState.challengeState?.passedPlayerIds.includes(myId);
  const canBlock = turnPhase === TurnPhase.AwaitingActionChallenge
    || (turnPhase === TurnPhase.AwaitingBlock && !gameState.blockPassedPlayerIds.includes(myId));

  if (canChallenge) return blockIsBluff ? 'both' : 'challenge';
  return canBlock && blockIsBluff ? 'block' : null;
}
