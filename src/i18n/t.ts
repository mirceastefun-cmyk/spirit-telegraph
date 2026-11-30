import en from './en.json';
import ro from './ro.json';

export type UiLanguage = 'en' | 'ro';
export type MessageKey = keyof typeof en;

const TABLES: Record<UiLanguage, Record<string, string>> = { en, ro };

/**
 * Looks up UI text for a language, falling back to English, then to the key.
 * Implements speak-app R2.6, R2.7
 */
export function t(lang: UiLanguage, key: MessageKey): string {
  return TABLES[lang][key] ?? en[key] ?? key;
}
