import wordsEn from '../../data/words-en.json';
import wordsRo from '../../data/words-ro.json';
import type { Settings } from './storage-adapter';

// Bundled by Vite at build time: no runtime network (R11.10).
const EN: readonly string[] = wordsEn;
const RO: readonly string[] = wordsRo;

/**
 * Word_List for the speech language.
 *
 * Implements speak-app R11.10, R11.12
 */
export function wordListFor(speechLanguage: Settings['speechLanguage']): readonly string[] {
  return speechLanguage === 'ro-RO' ? RO : EN;
}
