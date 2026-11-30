/**
 * Pure word suggestion engine (English and Romanian).
 * Implements speak-app R11
 */

/** A personal vocabulary entry. Implements speak-app R11.7 */
export interface VocabEntry {
  readonly word: string;
  readonly useCount: number;
}

const CEDILLA_TO_COMMA: Readonly<Record<string, string>> = {
  'ş': 'ș',
  'ţ': 'ț',
  'Ş': 'Ș',
  'Ţ': 'Ț',
};

const DIACRITIC_TO_ASCII: Readonly<Record<string, string>> = {
  'ă': 'a',
  'â': 'a',
  'î': 'i',
  'ș': 's',
  'ț': 't',
};

/**
 * Replaces cedilla forms (ş, ţ) with comma-below forms (ș, ț).
 * Implements speak-app R11.6
 */
export function normaliseCedilla(text: string): string {
  let out = '';
  for (const ch of text) out += CEDILLA_TO_COMMA[ch] ?? ch;
  return out;
}

/**
 * Lowercases and maps ă/â/î/ș/ț (and the cedilla forms ş/ţ) to ASCII.
 * Implements speak-app R11.2, R11.5
 */
export function foldDiacritics(word: string): string {
  let out = '';
  for (const ch of normaliseCedilla(word).toLowerCase()) out += DIACRITIC_TO_ASCII[ch] ?? ch;
  return out;
}

/**
 * Returns up to `limit` suggestions for `prefix`: personal vocabulary first
 * (higher use count first, ties by input order), then the frequency-ordered
 * word list. Matching compares folded forms; returned words are lowercase,
 * keep their diacritics and use comma-below forms. Duplicates (same folded
 * form and spelling) are removed. An empty or whitespace prefix yields [].
 * Deterministic and side-effect free.
 * Implements speak-app R11.2, R11.3, R11.4, R11.5, R11.6, R11.7, R11.8, R11.9, R11.18
 */
export function suggest(
  prefix: string,
  wordList: readonly string[],
  personalVocab: readonly VocabEntry[],
  limit = 3,
): string[] {
  const foldedPrefix = foldDiacritics(prefix.trim());
  if (foldedPrefix === '' || !(limit > 0)) return [];

  const ranked = personalVocab
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.useCount - a.entry.useCount || a.index - b.index)
    .map(({ entry }) => entry.word);

  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...ranked, ...wordList]) {
    const word = normaliseCedilla(raw).toLowerCase();
    const folded = foldDiacritics(word);
    if (!folded.startsWith(foldedPrefix)) continue;
    const key = `${folded}|${word}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(word);
    if (result.length >= limit) break;
  }
  return result;
}
