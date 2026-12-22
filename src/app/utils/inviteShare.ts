/**
 * The phone's own share sheet for a room invite (Web Share API). Support is
 * a question about the browser, so ask it only after mount: the server and
 * the first client render must agree.
 */

export interface InviteShareData {
  /** One short line in the sender's language. */
  text: string;
  url: string;
}

export type ShareNavigator = Partial<Pick<Navigator, 'share' | 'canShare'>>;

function browserNavigator(): ShareNavigator | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator;
}

/** Whether this browser has a share sheet and will take this invite. */
export function canShareInvite(data: InviteShareData, nav: ShareNavigator | undefined = browserNavigator()): boolean {
  if (typeof nav?.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try {
    return nav.canShare(data);
  } catch {
    return false;
  }
}

/**
 * Open the share sheet. Closing it without choosing anything (AbortError) is
 * the player's answer, so nothing follows. Any other failure copies the link
 * instead, so the tap still gets them an invite.
 */
export async function shareInvite(
  data: InviteShareData,
  copyLink: () => void,
  nav: ShareNavigator | undefined = browserNavigator(),
): Promise<'shared' | 'cancelled' | 'copied'> {
  try {
    if (!nav?.share) throw new Error('Web Share is not available');
    await nav.share(data);
    return 'shared';
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
    copyLink();
    return 'copied';
  }
}
