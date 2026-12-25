'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Modal } from '../ui/Modal';
import { useSocket } from '../../hooks/useSocket';
import { useGameStore } from '../../stores/gameStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { haptic } from '../../utils/haptic';
import { GameMode, type RoomOrigin } from '@/shared/types';
import { useT, gameModeName } from '../../i18n';

interface QuickPlaySheetProps {
  open: boolean;
  onClose: () => void;
}

export function QuickPlaySheet({ open, onClose }: QuickPlaySheetProps) {
  const t = useT();
  const router = useRouter();
  const { joinMatchmakingQueue, leaveMatchmakingQueue, queueStatus, matchFound, clearMatchFound } = useSocket();
  const { setError, setRoom, clearRoom } = useGameStore();
  const setLocale = useSettingsStore(s => s.setLocale);

  const [mode, setMode] = useState<GameMode>(GameMode.Classic);
  const [playerName, setPlayerName] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setErrorLocal] = useState<string | null>(null);

  useEffect(() => {
    if (matchFound) {
      setSearching(false);
      // Auto-join the matched room
      setRoom(matchFound.roomCode, matchFound.playerId);
      // Store session token for reconnection
      if (typeof window !== 'undefined' && matchFound.sessionToken) {
        sessionStorage.setItem('coup_session_token', matchFound.sessionToken);
      }
      // Navigate to the room page
      router.push(`/${matchFound.roomCode}`);
      clearMatchFound();
    }
  }, [matchFound, setRoom, router, clearMatchFound]);

  useEffect(() => {
    setLocale(useSettingsStore.getState().locale ?? null);
  }, [setLocale]);

  const handleFindMatch = useCallback(async () => {
    if (!playerName.trim()) {
      setErrorLocal(t('errors.name_required'));
      return;
    }
    setErrorLocal(null);
    setSearching(true);
    try {
      await joinMatchmakingQueue(playerName.trim(), mode);
      haptic();
    } catch (err) {
      setSearching(false);
      setErrorLocal(err instanceof Error ? err.message : t('errors.generic'));
    }
  }, [playerName, mode, joinMatchmakingQueue, t]);

  const handleCancel = useCallback(() => {
    setSearching(false);
    leaveMatchmakingQueue();
    haptic();
  }, [leaveMatchmakingQueue]);

  const handleModeChange = useCallback((next: GameMode) => {
    setMode(next);
    haptic();
  }, []);

  if (!open) return null;

  const waiting = queueStatus?.waiting ?? 0;
  const position = queueStatus?.position ?? 0;
  const estimatedWait = queueStatus?.estimatedWaitMs ?? 0;

  return (
    <Modal open={open} onClose={onClose} title={t('quickplay.title')} maxWidth="max-w-md">
      {!matchFound && (
        <>
          <div className="space-y-4">
            {/* Mode selection */}
            <div>
              <span className="text-sm font-medium text-coup-text-secondary block mb-2">
                {t('quickplay.gameMode')}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => handleModeChange(GameMode.Classic)}
                  className={`flex-1 py-2 px-4 rounded-lg border transition-all ${
                    mode === GameMode.Classic
                      ? 'bg-coup-accent border-coup-accent text-coup-accent-foreground font-semibold'
                      : 'border-coup-border text-coup-text hover:bg-coup-muted'
                  }`}
                >
                  {gameModeName(t, GameMode.Classic)}
                </button>
                <button
                  onClick={() => handleModeChange(GameMode.Reformation)}
                  className={`flex-1 py-2 px-4 rounded-lg border transition-all ${
                    mode === GameMode.Reformation
                      ? 'bg-coup-accent border-coup-accent text-coup-accent-foreground font-semibold'
                      : 'border-coup-border text-coup-text hover:bg-coup-muted'
                  }`}
                >
                  {gameModeName(t, GameMode.Reformation)}
                </button>
              </div>
            </div>

            {/* Player name */}
            <div>
              <label className="text-sm font-medium text-coup-text-secondary block mb-1">
                {t('quickplay.playerName')}
              </label>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder={t('quickplay.enterName')}
                className="w-full px-3 py-2 rounded-lg border border-coup-border bg-coup-background text-coup-text focus:border-coup-accent focus:outline-none"
                maxLength={20}
                autoFocus
                disabled={searching}
              />
            </div>

            {/* Error */}
            {error && (
              <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
                {error}
              </div>
            )}

            {/* Queue status */}
            {searching && (
              <div className="rounded-lg bg-coup-muted border border-coup-border p-4 text-center">
                <span className="text-coup-text-secondary text-sm block mb-1">
                  {t('quickplay.searching')}
                </span>
                <span className="text-lg font-mono text-coup-accent">
                  {position}{' / '}{waiting}
                </span>
                <p className="text-sm text-coup-text-secondary mt-2">
                  {t('quickplay.estimatedWait', { seconds: Math.ceil(estimatedWait / 1000) })}
                </p>
                <button
                  onClick={handleCancel}
                  className="mt-4 py-2 px-4 rounded-lg border border-coup-border text-coup-text hover:bg-coup-accent/10 transition-colors"
                >
                  {t('quickplay.cancel')}
                </button>
              </div>
            )}

            {/* Find Match button */}
            {!searching && (
              <button
                onClick={handleFindMatch}
                disabled={!playerName.trim()}
                className="w-full py-3 px-4 rounded-lg bg-coup-accent text-coup-accent-foreground font-semibold hover:bg-coup-accent/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {t('quickplay.findMatch')}
              </button>
            )}
          </div>
        </>
      )}

      {matchFound && (
        <div className="rounded-lg bg-coup-success/10 border border-coup-success/20 p-4 text-center">
          <h3 className="font-semibold text-coup-text mb-1">{t('quickplay.matchFound')}</h3>
          <p className="text-sm text-coup-text-secondary mb-3">
            {t('quickplay.roomCode', { code: matchFound.roomCode })}
          </p>
          <p className="text-xs text-coup-text-secondary">
            {t('quickplay.redirecting')}
          </p>
        </div>
      )}
    </Modal>
  );
}
