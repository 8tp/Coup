'use client';

import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Modal } from '../ui/Modal';
import { useInviteShare } from '../../hooks/useInviteShare';
import { haptic } from '../../utils/haptic';
import { useT } from '../../i18n';

interface QRShareModalProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
}

export function QRShareModal({ open, onClose, roomCode }: QRShareModalProps) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const copyLink = (link: string) => {
    haptic();
    setCopied(true);
    setCopyError(false);
    setTimeout(() => setCopied(false), 2000);

    if (!navigator.clipboard?.writeText) {
      setCopyError(true);
      setCopied(false);
      setTimeout(() => setCopyError(false), 2000);
      return;
    }

    navigator.clipboard.writeText(link).catch(() => {
      setCopyError(true);
      setCopied(false);
      setTimeout(() => setCopyError(false), 2000);
    });
  };

  const { url, canShare, share } = useInviteShare(roomCode, copyLink);

  return (
    <Modal open={open} onClose={onClose} title={t('lobby.shareRoom')}>
      <div className="flex flex-col items-center space-y-4">
        {/* QR Code */}
        <div className="bg-white rounded-xl p-4">
          <QRCodeSVG value={url} size={200} />
        </div>

        {/* Link */}
        <p className="text-gray-400 text-sm text-center break-all" dir="ltr">{url}</p>
        <p className="min-h-4 text-xs text-center" aria-live="polite">
          {copied && <span className="text-green-400">{t('lobby.linkCopied')}</span>}
          {copyError && <span className="text-red-300">{t('lobby.copyLinkFailed')}</span>}
        </p>

        {canShare && (
          <button type="button" onClick={() => { haptic(); share(); }} className="btn-primary w-full">
            {t('lobby.shareInvite')}
          </button>
        )}

        {/* Copy Link Button: the main action only where there is no share sheet */}
        <button
          type="button"
          onClick={() => copyLink(url)}
          className={`${canShare ? 'btn-secondary' : 'btn-primary'} w-full`}
        >
          {copied ? t('lobby.copied') : t('lobby.copyLink')}
        </button>

        {/* Close */}
        <button
          type="button"
          onClick={() => { haptic(); onClose(); }}
          className="btn-secondary w-full"
        >
          {t('common.close')}
        </button>
      </div>
    </Modal>
  );
}
