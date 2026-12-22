'use client';

import { useEffect, useRef } from 'react';
import { ClientGameState, TurnPhase } from '@/shared/types';
import { getSocket } from '../../hooks/useSocket';
import { usePendingAnswer } from '../../hooks/usePendingAnswer';
import { haptic } from '../../utils/haptic';
import { useT } from '../../i18n';
import { playerName } from './tableText';
import { useSettingsStore } from '../../stores/settingsStore';
import { explainLastLoss } from '../../utils/lossReason';
import { LossReason } from './LossReason';

interface WaitingViewProps {
  gameState: ClientGameState;
  /** Leave the room and go back to the menu. */
  onLeave?: () => void;
  /** Start a fresh Play vs Bots game. Offered only when you are the one human here. */
  onNewGame?: () => void;
  /** A new game is being dealt: the buttons stay put but stop answering. */
  busy?: boolean;
}

/**
 * The panel opens where "lose this card" was a moment ago, and a pick is
 * final, so a double tap on the card must not choose a name.
 */
const PICK_GUARD_MS = 500;

/**
 * The seat of a player who has been knocked out.
 *
 * The game does not stop for them: the others (often all bots) play it out,
 * and they can stay and watch it to the end. What they need from the table is
 * to know that this is a choice, and the two ways out of it: leave, or, when
 * nobody else here is a person, deal a new game against bots straight away.
 *
 * While they watch they get one pick for who will win. The server keeps it to
 * itself until the game is over (`WinnerPredictions`), and only then does the
 * game-over screen show who was right.
 *
 * It sits in the dock where your actions would be, on every screen size, so it
 * never covers the middle of the felt the watcher is following.
 *
 * Every other "waiting for X" line that used to live here is the phase line's
 * job (PhaseStatus), and the centre says each thing once.
 */
export function WaitingView({ gameState, onLeave, onNewGame, busy }: WaitingViewProps) {
  const t = useT();
  const { pending, answer } = usePendingAnswer(gameState);
  const tableHints = useSettingsStore(s => s.tableHintsEnabled);
  const { turnPhase, myId, players, myPrediction } = gameState;

  const me = players.find(p => p.id === myId);
  const isOut = !!me && !me.isAlive;
  const outSince = useRef(0);
  useEffect(() => { if (isOut) outSince.current = Date.now(); }, [isOut]);

  // The game-over overlay takes over from here.
  if (turnPhase === TurnPhase.GameOver) return null;
  if (!isOut) return null;

  const onlyHuman = players.filter(p => !p.isBot).length === 1;
  const offerNewGame = onlyHuman && !!onNewGame;
  // Other people's picks are only worth mentioning when there are other people.
  const shared = onlyHuman ? 'no' : 'yes';
  const picked = players.find(p => p.id === myPrediction);

  const predict = (targetId: string) => {
    if (Date.now() - outSince.current < PICK_GUARD_MS) return;
    answer(`predict:${targetId}`, () => {
      haptic(80);
      getSocket().emit('game:predict_winner', { targetId });
    });
  };

  return (
    <div className="prompt-info watch-panel" role="region" aria-label={t('game.watch.label')}>
      {/* Only this part scrolls when a short phone runs out of height, so the
          ways out below it are always on screen. */}
      <div className="watch-body">
        <p className="watch-title type-display">{t('game.watch.title')}</p>
        {/* A last card goes with no prompt, so this panel is where its reason can be read. */}
        {tableHints && <LossReason explanation={explainLastLoss(gameState.actionLog, myId)} />}
        <p className="watch-copy" role="status">
          {!picked
            ? t('game.predict.prompt', { shared })
            : picked.isAlive
              ? t.rich('game.predict.made', { name: playerName(picked.name), shared })
              : t.rich('game.predict.out', { name: playerName(picked.name) })}
        </p>
        {!picked && (
          <div className="watch-picks" role="group" aria-label={t('game.predict.group')}>
            {players.filter(p => p.isAlive).map(p => (
              <button
                key={p.id}
                className="btn-secondary watch-pick"
                aria-label={t('game.predict.choose', { name: p.name })}
                data-pending={pending === `predict:${p.id}` || undefined}
                onClick={() => predict(p.id)}
              >
                <bdi>{p.name}</bdi>
              </button>
            ))}
          </div>
        )}
      </div>
      {(onLeave || offerNewGame) && (
        <div className="watch-actions">
          {offerNewGame && (
            <button
              className="btn-primary"
              aria-disabled={busy || undefined}
              onClick={() => { if (busy) return; haptic(80); onNewGame?.(); }}
            >
              {busy ? t('game.dealing') : t('game.watch.newGame')}
            </button>
          )}
          {onLeave && (
            <button
              className="btn-secondary"
              aria-disabled={busy || undefined}
              onClick={() => { if (busy) return; haptic(); onLeave(); }}
            >
              {t('game.watch.leave')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
