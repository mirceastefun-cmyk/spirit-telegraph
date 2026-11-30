import { t } from '@/i18n/t';
import type { UiLanguage } from '@/i18n/t';

export interface SuggestionListProps {
  readonly lang: UiLanguage;
  readonly suggestions: readonly string[];
  readonly selected: number;
}

/**
 * Suggestions for the current word. The selected one carries a text marker as well as
 * `aria-current`, so selection is not shown by colour alone.
 *
 * Implements speak-app R11.12, R11.14, R11.15
 */
export function SuggestionList({ lang, suggestions, selected }: SuggestionListProps) {
  return (
    <div className="suggestion-area">
      {suggestions.length === 0 ? (
        <p className="suggestion-empty">{t(lang, 'suggest.none')}</p>
      ) : (
        <ul aria-label={t(lang, 'suggest.label')} className="suggestion-list">
          {suggestions.map((word, i) => (
            <li
              key={word}
              className="suggestion-item"
              aria-current={i === selected ? 'true' : undefined}
              data-selected={i === selected}
            >
              <span aria-hidden="true">{i === selected ? '▶ ' : ''}</span>
              {word.toUpperCase()}
              {i === selected && (
                <span className="visually-hidden"> ({t(lang, 'suggest.selected')})</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
