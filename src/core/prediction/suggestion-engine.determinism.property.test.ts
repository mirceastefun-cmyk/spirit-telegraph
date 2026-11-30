import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { suggest, type VocabEntry } from './suggestion-engine';

const word = fc.string({ unit: fc.constantFrom(...'abcdeAB ăâîșțşţ'.split('')), maxLength: 8 });
const vocabEntry: fc.Arbitrary<VocabEntry> = fc.record({
  word,
  useCount: fc.integer({ min: 0, max: 5 }),
});

describe('suggestion engine determinism', () => {
  /**
   * Property 6: Suggestions are deterministic
   * **Validates: Requirements 11.9**
   */
  it('Property 6: same arguments give equal arrays in the same order', () => {
    fc.assert(
      fc.property(
        word,
        fc.array(word, { maxLength: 20 }),
        fc.array(vocabEntry, { maxLength: 10 }),
        fc.integer({ min: 0, max: 6 }),
        (prefix, wordList, vocab, limit) => {
          const first = suggest(prefix, wordList, vocab, limit);
          const second = suggest(
            prefix,
            structuredClone(wordList),
            structuredClone(vocab),
            limit,
          );
          expect(second).toEqual(first);
        },
      ),
      { numRuns: 150 },
    );
  });
});
