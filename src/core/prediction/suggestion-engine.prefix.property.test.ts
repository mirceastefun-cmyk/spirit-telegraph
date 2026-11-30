import { describe, it } from 'vitest';
import fc from 'fast-check';
import { foldDiacritics, suggest } from './suggestion-engine';

const letter = fc.constantFrom(
  ...'abcdefghijklmnopqrstuvwxyzABCDEZ'.split(''),
  ...'ăâîșțşţĂÂÎȘȚŞŢ'.split(''),
);
const word = fc.array(letter, { minLength: 1, maxLength: 8 }).map((cs) => cs.join(''));
const prefix = fc
  .tuple(fc.constantFrom('', ' ', '  '), fc.array(letter, { maxLength: 4 }), fc.constantFrom('', ' '))
  .map(([a, cs, b]) => a + cs.join('') + b);
const vocab = fc.array(
  fc.record({ word, useCount: fc.integer({ min: 0, max: 50 }) }),
  { maxLength: 15 },
);

describe('suggestion-engine prefix property', () => {
  /**
   * Feature: speak-app, Property 1: Suggestions only match the prefix's folded form
   * **Validates: Requirements 11.2**
   */
  it('every suggestion folds to a string starting with the folded prefix', () => {
    fc.assert(
      fc.property(
        prefix,
        fc.array(word, { maxLength: 30 }),
        vocab,
        fc.integer({ min: 1, max: 6 }),
        (p, words, v, limit) => {
          const folded = foldDiacritics(p.trim());
          return suggest(p, words, v, limit).every((s) => foldDiacritics(s).startsWith(folded));
        },
      ),
      { numRuns: 150 },
    );
  });
});
