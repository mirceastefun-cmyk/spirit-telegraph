import { describe, it } from 'vitest';
import fc from 'fast-check';
import { suggest } from './suggestion-engine';

const letters = fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split(''));
const text = (min: number, max: number) =>
  fc.array(letters, { minLength: min, maxLength: max }).map((cs) => cs.join(''));

describe('suggestion-engine ranking property', () => {
  /**
   * Feature: speak-app, Property 5: Higher use count ranks first within the same source
   * **Validates: Requirements 11.7**
   */
  it('a personal-vocab entry with a higher use count appears before one with a lower count', () => {
    fc.assert(
      fc.property(
        text(1, 3),
        fc.uniqueArray(
          fc.record({ suffix: text(0, 5), useCount: fc.integer({ min: 0, max: 50 }) }),
          { minLength: 2, maxLength: 12, selector: (e) => e.suffix },
        ),
        (p, entries) => {
          const vocab = entries.map((e) => ({ word: p + e.suffix, useCount: e.useCount }));
          const result = suggest(p, [], vocab, 1000);
          for (const a of vocab) {
            for (const b of vocab) {
              if (a.useCount > b.useCount) {
                if (result.indexOf(a.word) < 0 || result.indexOf(a.word) >= result.indexOf(b.word)) {
                  return false;
                }
              }
            }
          }
          return true;
        },
      ),
      { numRuns: 150 },
    );
  });
});
