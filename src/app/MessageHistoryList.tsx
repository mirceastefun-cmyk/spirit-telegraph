import { t } from '@/i18n/t';
import type { UiLanguage } from '@/i18n/t';
import type { HistoryEntry } from './storage-adapter';

export interface MessageHistoryListProps {
  readonly lang: UiLanguage;
  readonly entries: readonly HistoryEntry[];
  readonly onPutBack: (text: string) => void;
}

/**
 * Message_History list with a "put back" button per entry (newest first).
 *
 * Implements speak-app R12.9
 */
export function MessageHistoryList({ lang, entries, onPutBack }: MessageHistoryListProps) {
  if (entries.length === 0) return <p>{t(lang, 'history.empty')}</p>;
  return (
    <ul aria-label={t(lang, 'history.title')} className="history-list">
      {[...entries].reverse().map((entry, i) => (
        <li key={`${entry.atMs}-${i}`}>
          <span className="history-text">{entry.text}</span>{' '}
          <button type="button" className="app-button" onClick={() => onPutBack(entry.text)}>
            {t(lang, 'history.putBack')}
            <span className="visually-hidden">: {entry.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
