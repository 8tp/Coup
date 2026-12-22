'use client';

import type { LogEntry } from '@/shared/types';
import { LogStamp, logKind, renderLogText, useLogContext } from '../LogLine';

/**
 * The newest log line on phones and tablets, in a strip between the header
 * and the table (Settings > Table hints). The strip has its own row and a
 * fixed height, so it never covers a seat, the plaque or the sheet, and a
 * longer line never moves the table. Tapping it opens the log.
 */
export function LatestEvent({ log, onOpen }: { log: LogEntry[]; onOpen: () => void }) {
  const ctx = useLogContext();
  const entry = log.findLast(e => e.eventType !== 'turn_start');
  return (
    <button type="button" className="latest-event" onClick={onOpen} title={ctx.t('log.openFull')}>
      {entry && (
        <span className="latest-event-line" data-kind={logKind(entry)} key={`${entry.timestamp}-${log.length}`}>
          <LogStamp entry={entry} />
          <span className="latest-event-text">{renderLogText(entry, ctx)}</span>
        </span>
      )}
    </button>
  );
}
