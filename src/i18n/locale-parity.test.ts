import { describe, expect, it } from 'vitest';
import en from './en.json';
import ro from './ro.json';

const enMap = en as Record<string, string>;
const roMap = ro as Record<string, string>;

const SPEAK_FIXES_KEYS = [
  'settings.typingSpeed',
  'settings.speedPreset.fast',
  'settings.speedPreset.normal',
  'settings.speedPreset.slow',
  'settings.speedPreset.verySlow',
  'settings.speedPreset.current',
  'calibration.open',
  'calibration.instruction',
  'calibration.progressPrefix',
  'calibration.result',
  'calibration.cancel',
  'suggest.kept.shown',
  'suggest.kept.cleared',
];

describe('locale files (speak-fixes)', () => {
  /** Validates: Requirements 6.2 (Property 18) */
  it('en.json and ro.json have identical key sets', () => {
    expect(Object.keys(enMap).sort()).toEqual(Object.keys(roMap).sort());
  });

  /** Validates: Requirements 6.2, 6.5 */
  it.each(SPEAK_FIXES_KEYS)('%s has a non-empty value in both locales', (key) => {
    expect(enMap[key]?.trim()).toBeTruthy();
    expect(roMap[key]?.trim()).toBeTruthy();
  });

  /** Validates: Requirements 6.5, 6.6 */
  it('Romanian calibration and speed strings use proper diacritics', () => {
    expect(roMap['calibration.open']).toContain('ă');
    expect(roMap['calibration.instruction']).toContain('ă');
    expect(roMap['calibration.instruction']).toContain('î');
    expect(roMap['calibration.instruction']).toContain('ș');
    expect(roMap['calibration.progressPrefix']).toContain('ă');
    expect(roMap['calibration.result']).toContain('ă');
    expect(roMap['calibration.cancel']).toContain('ă');
    expect(roMap['settings.speedPreset.current']).toContain('ă');
    expect(roMap['suggest.kept.cleared']).toContain('â');
    expect(roMap['suggest.kept.shown']).toContain('â');
    expect(roMap['suggest.kept.shown']).toContain('ă');
  });

  /** Validates: Requirements 6.6 — no cedilla variants (ş, ţ) anywhere */
  it('Romanian uses comma-below ș/ț, never cedilla ş/ţ', () => {
    for (const value of Object.values(roMap)) {
      expect(value).not.toMatch(/[şţŞŢ]/);
    }
  });
});
