'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Character, type ClientGameState } from '@/shared/types';
import { characterName, useT, type Translator } from '../../i18n';
import { useGameStore } from '../../stores/gameStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { doubleLossRisk, hiddenCount } from '../../utils/claimHints';
import { explainLastLoss, type LossCause, type LossExplanation } from '../../utils/lossReason';
import { LogCharacter, useLogContext, type LogContext } from './LogLine';

/** How long the note stays once nothing covers it: two or three sentences, read twice. */
export const LOSS_NOTE_MS = 10_000;

/** One cause as a sentence. Names and characters look as they do in the log. */
function causeText(cause: LossCause, ctx: LogContext): ReactNode {
  const { t } = ctx;
  switch (cause.kind) {
    case 'coup':
      return t.rich('prompts.why.coup', { by: named(cause.by, ctx) });
    case 'assassination':
      return t.rich('prompts.why.assassination', { by: named(cause.by, ctx) });
    case 'wrongChallenge':
    case 'wrongBlockChallenge':
    case 'embezzleWrongChallenge':
      return t.rich(`prompts.why.${cause.kind}`, { other: named(cause.other, ctx), character: card(cause.character, t) });
    case 'claimBluff':
    case 'blockBluff':
    case 'embezzleCaught':
      return t.rich(`prompts.why.${cause.kind}`, { by: named(cause.by, ctx), character: card(cause.character, t) });
  }
}

function named(id: string | null, ctx: LogContext): ReactNode {
  return <bdi className="log-name">{(id && ctx.names.get(id)) || ctx.t('log.unknownPlayer')}</bdi>;
}

function card(character: Character, t: Translator): ReactNode {
  return <LogCharacter character={character} t={t} />;
}

/** Why you lost a card, or both: who and what, in the reader's language. */
export function LossReason({ explanation, className = '' }: { explanation: LossExplanation | null; className?: string }) {
  const ctx = useLogContext();
  if (!explanation) return null;
  const { double, causes } = explanation;
  let lines: ReactNode[];
  if (double) {
    lines = [double.via === 'wrongChallenge'
      ? ctx.t.rich('prompts.why.bothWrongChallenge', { other: named(double.other, ctx), character: card(double.character, ctx.t) })
      : ctx.t.rich('prompts.why.bothCaughtBlock', {
        by: named(double.by, ctx),
        assassin: named(double.assassin, ctx),
        character: card(double.character, ctx.t),
      })];
  } else {
    lines = causes.map(cause => causeText(cause, ctx));
  }
  return (
    <div className={`loss-why ${className}`} data-loss={double ? 'double' : causes[causes.length - 1].kind}>
      {lines.map((line, i) => <p key={i}>{line}</p>)}
    </div>
  );
}

/** Before you answer an Assassinate with two cards: a mistake here costs both. */
export function DoubleLossWarning({ gameState }: { gameState: ClientGameState }) {
  const t = useT();
  const tableHints = useSettingsStore(s => s.tableHintsEnabled);
  const risk = tableHints ? doubleLossRisk(gameState) : null;
  if (!risk) return null;
  return (
    <p className="risk-note" data-risk={risk}>
      {t(`prompts.risk.${risk}`, { character: characterName(t, Character.Contessa) })}
    </p>
  );
}

/**
 * The reason again, once the card is gone and you play on. It waits for the
 * challenge reveal to clear the screen, stays for a few seconds, and steps
 * aside (globals.css) while you have an answer to give. A knocked-out player
 * reads it on the watching panel instead, where it stays.
 */
export function LossNote({ gameState }: { gameState: ClientGameState }) {
  const revealing = useGameStore(s => !!s.challengeReveal);
  const me = gameState.players.find(p => p.id === gameState.myId);
  const hidden = me ? hiddenCount(me.influences) : 0;
  const seenHidden = useRef(hidden);
  const [note, setNote] = useState<LossExplanation | null>(null);

  useEffect(() => {
    // Only a loss seen happening: a player rejoining is not told an old one.
    if (hidden < seenHidden.current) setNote(explainLastLoss(gameState.actionLog, gameState.myId));
    seenHidden.current = hidden;
  }, [hidden, gameState.actionLog, gameState.myId]);

  useEffect(() => {
    if (!note || revealing) return;
    const timer = setTimeout(() => setNote(null), LOSS_NOTE_MS);
    return () => clearTimeout(timer);
  }, [note, revealing]);

  if (!note || !me?.isAlive) return null;
  return (
    <div className="prompt-info loss-note" role="status">
      <LossReason explanation={note} />
    </div>
  );
}
