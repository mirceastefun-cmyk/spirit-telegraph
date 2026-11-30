import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Validates speak-app R11.6, R11.10, R11.11 */
function load(name: string): string[] {
  const url = new URL(`./${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as string[];
}

describe.each(['words-en.json', 'words-ro.json'])('%s', (file) => {
  const words = load(file);

  it('holds exactly 3,000 unique words', () => {
    expect(words).toHaveLength(3000);
    expect(new Set(words).size).toBe(3000);
  });

  it('is lowercase letters only and has no cedilla forms', () => {
    for (const w of words) {
      expect(w).toBe(w.toLowerCase());
      expect(w).toMatch(/^\p{L}+$/u);
      expect(w).not.toMatch(/[şţŞŢ]/u);
    }
  });
});
