import { describe, expect, it } from 'vitest';
import { foldDiacritics, suggest } from './suggestion-engine';

describe('foldDiacritics', () => {
  it('folds Romanian diacritics and cedilla forms', () => {
    expect(foldDiacritics('Stă ÎNȚELEG şţâ')).toBe('sta inteleg sta');
  });
});

describe('suggest', () => {
  const words = ['water', 'want', 'was', 'warm'];

  it('returns English matches in frequency order, limited to 3', () => {
    expect(suggest('WA', words, [])).toEqual(['water', 'want', 'was']);
  });

  it('returns [] for empty or whitespace prefix', () => {
    expect(suggest('', words, [])).toEqual([]);
    expect(suggest('   ', words, [])).toEqual([]);
  });

  it('matches Romanian words by folded prefix and keeps diacritics', () => {
    expect(suggest('STA', ['stă', 'stau', 'masă'], [])).toEqual(['stă', 'stau']);
  });

  it('normalises cedilla to comma-below in returned words', () => {
    expect(suggest('SA', ['şase'], [])).toEqual(['șase']);
    expect(suggest('ș', ['șase'], [])).toEqual(['șase']);
    expect(suggest('ş', ['șase'], [])).toEqual(['șase']);
  });

  it('ranks personal vocabulary first by use count, ties by input order, then word list', () => {
    const vocab = [
      { word: 'wanda', useCount: 2 },
      { word: 'wally', useCount: 5 },
      { word: 'wendy', useCount: 5 },
      { word: 'wilma', useCount: 9 },
    ];
    expect(suggest('wa', words, vocab)).toEqual(['wally', 'wanda', 'water']);
    expect(suggest('wa', words, vocab, 6)).toEqual(['wally', 'wanda', 'water', 'want', 'was', 'warm']);
  });

  it('deduplicates by folded form plus spelling but keeps distinct spellings', () => {
    expect(suggest('sta', ['stă', 'stă', 'sta'], [{ word: 'stă', useCount: 1 }], 5)).toEqual(['stă', 'sta']);
  });
});
