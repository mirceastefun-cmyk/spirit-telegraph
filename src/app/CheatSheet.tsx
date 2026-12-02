import { COMMAND_TABLE } from '@/core/commands/command-table';
import { MORSE_ALPHABET } from '@/core/morse/morse-alphabet';
import { TapGrid } from './TapGrid';
import { t } from '@/i18n/t';
import type { UiLanguage } from '@/i18n/t';

/** Shows a dot-dash pattern with a spoken-friendly text alternative. */
function Pattern({ pattern }: { readonly pattern: string }) {
  return <span className="cheat-pattern">{pattern.replaceAll('.', '·').replaceAll('-', '–')}</span>;
}

/**
 * Cheat_Sheet: the 48 alphabet entries and the seven commands with their patterns.
 *
 * Implements speak-app R6.1
 */
export function CheatSheet({ lang }: { readonly lang: UiLanguage }) {
  return (
    <div className="cheat-sheet">
      <h3>{t(lang, 'cheat.alphabet')}</h3>
      <ul aria-label={t(lang, 'cheat.alphabet')} className="cheat-list" data-testid="cheat-alphabet">
        {[...MORSE_ALPHABET].map(([char, pattern]) => (
          <li key={char}>
            <strong>{char.toUpperCase()}</strong> <Pattern pattern={pattern} />
          </li>
        ))}
      </ul>
      <h3>{t(lang, 'cheat.commands')}</h3>
      <ul aria-label={t(lang, 'cheat.commands')} className="cheat-list" data-testid="cheat-commands">
        {[...COMMAND_TABLE].map(([pattern, name]) => (
          <li key={name}>
            <strong>{name}</strong> <Pattern pattern={pattern} />
          </li>
        ))}
      </ul>
      <h3>{t(lang, 'cheat.tap')}</h3>
      <TapGrid row={0} col={0} lang={lang} reference />
    </div>
  );
}
