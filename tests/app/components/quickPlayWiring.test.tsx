/**
 * The two doors into a solo game: the home screen's choice, and New game on
 * the knocked-out panel. Pages render to static markup; the panel's handler
 * is taken from the props the page hands to GameTable.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameMode, type ClientGameState } from '@/shared/types';

const socket = {
  createRoom: vi.fn(async () => ({ roomCode: 'WXYZ', playerId: 'me' })),
  updateRoomSettings: vi.fn(async () => {}),
  addBots: vi.fn(async () => ['a', 'b', 'c']),
  startGame: vi.fn(),
  leaveRoom: vi.fn(),
  subscribeToBrowser: vi.fn(),
  unsubscribeFromBrowser: vi.fn(),
};
const router = { push: vi.fn(), replace: vi.fn() };
let tableProps: { onNewGame?: () => Promise<void> } = {};

vi.mock('@/app/hooks/useSocket', () => ({ useSocket: () => socket }));
vi.mock('@/app/hooks/useMusicDirector', () => ({ useLobbyMusic: () => {}, useGameMusic: () => {} }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useParams: () => ({ roomCode: 'ABCD' }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/components/game/GameTable', () => ({
  GameTable: (props: typeof tableProps) => { tableProps = props; return null; },
}));

import Home from '@/app/page';
import GamePage from '@/app/game/[roomCode]/page';
import { useGameStore } from '@/app/stores/gameStore';

beforeEach(() => {
  vi.clearAllMocks();
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  });
});

describe('home screen', () => {
  it('shows the choice, Classic first and chosen, with a line on what Reformation adds', () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>Classic</);
    expect(html).toMatch(/role="radio" aria-checked="false"[^>]*>Reformation</);
    expect(html).toContain('Reformation adds two factions and the Inquisitor');
    expect(html.indexOf('>Reformation<')).toBeLessThan(html.indexOf('Play vs Bots'));
  });
});

describe('New game on the knocked-out panel', () => {
  // Server rendering reads the store's initial state, so the game on the table goes there.
  function renderTable(gameMode: GameMode, useInquisitor: boolean) {
    const gameState = { gameMode, useInquisitor, players: [{ id: 'me', name: 'Alice' }] } as unknown as ClientGameState;
    Object.assign(useGameStore.getInitialState(), { gameState, playerId: 'me' });
    useGameStore.setState({ gameState, playerId: 'me' });
    renderToStaticMarkup(<GamePage />);
  }

  it.each([
    [GameMode.Classic, false],
    [GameMode.Reformation, true],
    [GameMode.Reformation, false],
  ])('deals %s again (Inquisitor: %s)', async (gameMode, useInquisitor) => {
    renderTable(gameMode, useInquisitor);
    await tableProps.onNewGame?.();
    expect(socket.createRoom).toHaveBeenCalledWith('Alice', false, 'quick_play');
    expect(socket.updateRoomSettings).toHaveBeenCalledWith(expect.objectContaining({ gameMode, useInquisitor }));
    expect(socket.updateRoomSettings.mock.invocationCallOrder[0])
      .toBeLessThan(socket.startGame.mock.invocationCallOrder[0]);
    expect(router.replace).toHaveBeenCalledWith('/game/WXYZ');
  });
});
