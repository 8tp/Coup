import { describe, expect, it, vi } from 'vitest';
import { canShareInvite, shareInvite } from '@/app/utils/inviteShare';

const invite = { text: 'Play Coup with me. Room code: ABCD', url: 'https://coup.example/lobby/ABCD' };

function failure(name: string): Error {
  return Object.assign(new Error(name), { name });
}

describe('canShareInvite', () => {
  it('needs share, and canShare to accept this invite', () => {
    const canShare = vi.fn(() => true);
    expect(canShareInvite(invite, { share: async () => {}, canShare })).toBe(true);
    expect(canShare).toHaveBeenCalledWith(invite);
    expect(canShareInvite(invite, { share: async () => {}, canShare: () => false })).toBe(false);
  });

  it('is false where the API is missing, partial or throws', () => {
    expect(canShareInvite(invite, undefined)).toBe(false);
    expect(canShareInvite(invite, {})).toBe(false);
    expect(canShareInvite(invite, { share: async () => {} })).toBe(false);
    expect(canShareInvite(invite, { canShare: () => true })).toBe(false);
    expect(canShareInvite(invite, { share: async () => {}, canShare: () => { throw new Error('no'); } })).toBe(false);
  });
});

describe('shareInvite', () => {
  it('sends the text and the room link, and copies nothing', async () => {
    const copyLink = vi.fn();
    const share = vi.fn(async () => {});
    await expect(shareInvite(invite, copyLink, { share })).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith(invite);
    expect(copyLink).not.toHaveBeenCalled();
  });

  it('does nothing when the player closes the sheet', async () => {
    const copyLink = vi.fn();
    const share = async () => { throw failure('AbortError'); };
    await expect(shareInvite(invite, copyLink, { share })).resolves.toBe('cancelled');
    expect(copyLink).not.toHaveBeenCalled();
  });

  it.each(['NotAllowedError', 'DataError', 'InvalidStateError'])('copies the link on %s', async (name) => {
    const copyLink = vi.fn();
    const share = async () => { throw failure(name); };
    await expect(shareInvite(invite, copyLink, { share })).resolves.toBe('copied');
    expect(copyLink).toHaveBeenCalledTimes(1);
  });

  it('copies the link when there is no sheet, or it throws at once', async () => {
    const copyLink = vi.fn();
    await shareInvite(invite, copyLink, {});
    await shareInvite(invite, copyLink, { share: () => { throw failure('TypeError'); } });
    expect(copyLink).toHaveBeenCalledTimes(2);
  });
});
