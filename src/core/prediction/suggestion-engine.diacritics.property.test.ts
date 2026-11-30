import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { suggest, foldDiacritics } from './suggestion-engine';

const COMMA_BELOW = ['ă', 'â', 'î', 'ș', 'ț'] as const;
const CEDILLA_TO_COMMA: Readonly<Record<string, string>> = { ş: 'ș', ţ: 'ț' };

const letter = fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split(''));
const diacritic = fc.constantFrom(...COMMA_BELOW);
const cedilla = fc.constantFrom('ş', 'ţ');

/** Word of 1-8 plain letters/diacritics/cedillas that contains at least one of the given special chars. */
const wordWith = (special: fc.Arbitrary<string>): fc.Arbitrary<string> =>
  fc
    .tuple(
      fc.array(fc.oneof(letter, diacritic, cedilla), { maxLength: 4 }),
      special,
      fc.array(fc.oneof(letter, diacritic, cedilla), { maxLength: 4 }),
    )
    .map(([a, s, b]) => [...a, s, ...b].join(''));

const toCommaBelow = (w: string): string =>
  [...w].map((c) => CEDILLA_TO_COMMA[c] ?? c).join('');

describe('suggestion-engine diacritics (Property 4)', () => {
  /**
   * Property 4: Diacritics are preserved, cedillas are normalised
   * **Validates: Requirements 11.5, 11.6**
   */
  it('keeps comma-below diacritics in returned words', () => {
    fc.assert(
      fc.property(wordWith(diacritic), (word) => {
        const prefix = word.slice(0, 1 + (word.length > 1 ? 1 : 0));
        const result = suggest(prefix, [word], []);
        expect(result).toContain(toCommaBelow(word));
        for (const r of result) {
          const expected = toCommaBelow(word);
          expect(r).toBe(expected);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('never returns cedilla forms and still matches them', () => {
    fc.assert(
      fc.property(
        wordWith(cedilla),
        fc.array(wordWith(fc.oneof(cedilla, diacritic)), { maxLength: 5 }),
        (word, others) => {
          const vocab = others.map((w, i) => ({ word: w, useCount: i }));
          const full = word;
          // Prefix typed with cedilla forms still matches the word.
          const fromList = suggest(full, [word], []);
          expect(fromList).toContain(toCommaBelow(word));
          // Same through personal vocabulary, with a comma-below typed prefix.
          const fromVocab = suggest(toCommaBelow(full), [], [{ word, useCount: 1 }], 10);
          expect(fromVocab).toContain(toCommaBelow(word));
          // No cedilla in any result, regardless of source.
          const all = [
            ...fromList,
            ...fromVocab,
            ...suggest(full, others, vocab, 50),
            ...suggest(foldDiacritics(full), [word, ...others], vocab, 50),
          ];
          for (const r of all) expect(r).not.toMatch(/[şţŞŢ]/);
        },
      ),
      { numRuns: 150 },
    );
  });
});
