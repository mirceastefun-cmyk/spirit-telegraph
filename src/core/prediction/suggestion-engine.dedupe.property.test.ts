import fc from 'fast-check';
import { describe, it } from 'vitest';
import { foldDiacritics, suggest } from './suggestion-engine';

// Small alphabet with diacritic/cedilla/case variants to force duplicates.
const wordArb = fc
  .array(fc.constantFrom('a', 'A', 'ă', 'â', 'î', 'ș', 'ş', 'ț', 'ţ', 's', 't', 'i'), {
    minLength: 1,
    maxLength: 4,
  })
  .map((chars) => chars.join(''));

const prefixArb = fc
  .array(fc.constantFrom('a', 'A', 'ă', 'â', 's', 'ș', 'ş', 't', 'i', 'î'), {
    minLength: 0,
    maxLength: 2,
  })
  .map((chars) => chars.join(''));

describe('suggestion-engine deduplication (Property 2)', () => {
  /**
   * Feature: speak-app, Property 2: Suggestions are deduplicated by folded form and spelling
   * **Validates: Requirements 11.3**
   */
  it('returns no two suggestions sharing both folded form and spelling', () => {
    fc.assert(
      fc.property(
        prefixArb,
        fc.array(wordArb, { maxLength: 30 }),
        fc.array(fc.record({ word: wordArb, useCount: fc.integer({ min: 0, max: 20 }) }), {
          maxLength: 15,
        }),
        fc.integer({ min: 1, max: 50 }),
        (prefix, wordList, vocab, limit) => {
          // Deliberately duplicate every entry.
          const result = suggest(
            prefix,
            [...wordList, ...wordList],
            [...vocab, ...vocab],
            limit,
          );
          const keys = result.map((w) => `${foldDiacritics(w)}|${w}`);
          return new Set(keys).size === keys.length;
        },
      ),
      { numRuns: 150 },
    );
  });
});
