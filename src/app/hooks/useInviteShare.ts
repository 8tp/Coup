'use client';

import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { canShareInvite, shareInvite } from '../utils/inviteShare';

/**
 * A room's invite: its link, and the native share sheet where there is one.
 * `canShare` is false until mounted, then answers for this browser.
 * `copyLink` is what the caller's Copy link button does; it is also the
 * fallback when the sheet fails.
 */
export function useInviteShare(roomCode: string, copyLink: (url: string) => void) {
  const t = useT();
  const [url, setUrl] = useState(`https://coup.8tp.dev/lobby/${roomCode}`);
  const [canShare, setCanShare] = useState(false);
  const text = t('lobby.shareText', { code: roomCode });

  useEffect(() => {
    setUrl(`${window.location.origin}/lobby/${roomCode}`);
  }, [roomCode]);

  useEffect(() => {
    setCanShare(canShareInvite({ text, url }));
  }, [text, url]);

  const share = () => shareInvite({ text, url }, () => copyLink(url));

  return { url, canShare, share };
}
