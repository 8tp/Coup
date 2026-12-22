/** The lobby and the share dialog with a share sheet, without one, and as the server renders them. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { useInviteShare } from '@/app/hooks/useInviteShare';

/** null: the real hook. Otherwise what it answers once mounted in such a browser. */
let mounted: boolean | null = null;

vi.mock('@/app/hooks/useInviteShare', async (importOriginal) => {
  const real = await importOriginal<{ useInviteShare: typeof useInviteShare }>();
  const answer: typeof useInviteShare = (code, copyLink) => {
    const invite = real.useInviteShare(code, copyLink);
    return mounted === null ? invite : { ...invite, canShare: mounted };
  };
  return { useInviteShare: answer };
});
vi.mock('@/app/hooks/useSocket', () => ({ useSocket: () => ({}) }));
vi.mock('@/app/hooks/useMusicDirector', () => ({ useLobbyMusic: () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => ({}), useParams: () => ({ roomCode: 'ABCD' }) }));

import LobbyPage from '@/app/lobby/[roomCode]/page';
import { QRShareModal } from '@/app/components/lobby/QRShareModal';

const lobby = () => renderToStaticMarkup(<LobbyPage />);
const modal = () => renderToStaticMarkup(<QRShareModal open onClose={() => {}} roomCode="ABCD" />);

beforeEach(() => { mounted = null; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('with a share sheet', () => {
  it('the lobby leads with Share invite and keeps both copy buttons', () => {
    mounted = true;
    const html = lobby();
    expect(html).toMatch(/class="btn-primary">Share invite</);
    expect(html).toContain('>Copy code<');
    expect(html).toContain('>Copy invite link<');
    expect(html.indexOf('Share invite')).toBeLessThan(html.indexOf('>Copy code<'));
  });

  it('the dialog leads with Share invite and Copy link steps back', () => {
    mounted = true;
    const html = modal();
    expect(html).toMatch(/class="btn-primary w-full">Share invite</);
    expect(html).toMatch(/class="btn-secondary w-full">Copy link</);
  });
});

describe('without one', () => {
  it('nothing changes', () => {
    mounted = false;
    expect(lobby()).not.toContain('Share invite');
    expect(lobby()).toContain('>Copy invite link<');
    expect(modal()).not.toContain('Share invite');
    expect(modal()).toMatch(/class="btn-primary w-full">Copy link</);
  });
});

it('the first render never offers the sheet, even where the browser has one', () => {
  vi.stubGlobal('navigator', { share: async () => {}, canShare: () => true });
  expect(lobby()).not.toContain('Share invite');
  expect(modal()).not.toContain('Share invite');
});
