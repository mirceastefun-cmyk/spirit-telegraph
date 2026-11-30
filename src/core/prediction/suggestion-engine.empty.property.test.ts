import fc from 'fast-check';
import { describe, it } from 'vitest';
import { suggest } from './suggestion-engine';

const whitespacePrefix = fc
  .array(fc.constantFrom('', ' ', '\t', '\n', '\r', '\u00a0', '\u2003'), { maxLength: 8 })
  .map((parts) => parts.join(''));

const wordList = fc.array(fc.string({ maxLength: 12 }), { maxLength: 30 });

const vocab = fc.array(
  fc.record({ word: fc.string({ maxLength: 12 }), useCount: fc.nat({ max: 1000 }) }),
  { maxLength: 15 },
);

describe('suggestion engine: empty prefix (property)', () => {
  /** **Validates: Requirements 11.4** */
  it('Property 3: empty or whitespace-only prefix yields no suggestions', () => {
    fc.assert(
      fc.property(
        whitespacePrefix,
        wordList,
        vocab,
        fc.integer({ min: 0, max: 10 }),
        (prefix, words, personal, limit) => {
          return (
            suggest(prefix, words, personal).length === 0 &&
            suggest(prefix, words, personal, limit).length === 0
          );
        },
      ),
      { numRuns: 150 },
    );
  });
});
