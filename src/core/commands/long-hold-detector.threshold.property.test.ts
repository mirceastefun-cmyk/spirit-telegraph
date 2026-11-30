// Feature: speak-app, Property 8: Spell threshold is the larger of the setting and the decoder threshold
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { effectiveHoldThreshold } from './long-hold-detector';

const longHoldTimeMs = fc.integer({ min: 1500, max: 10000 });
const morseLongHoldMs = fc.integer({ min: 1, max: 100000 });

describe('Property 8: Spell threshold is the larger of the setting and the decoder threshold', () => {
  /** **Validates: Requirements 9.1, 9.16** */
  it('spell uses the max of the setting and the decoder threshold', () => {
    fc.assert(
      fc.property(longHoldTimeMs, morseLongHoldMs, (setting, decoder) => {
        expect(effectiveHoldThreshold('spell', setting, decoder)).toBe(Math.max(setting, decoder));
      }),
      { numRuns: 150 },
    );
  });

  /** **Validates: Requirements 9.1, 9.16** */
  it('yesno and phrases use the setting only', () => {
    fc.assert(
      fc.property(
        longHoldTimeMs,
        morseLongHoldMs,
        fc.constantFrom('yesno' as const, 'phrases' as const),
        (setting, decoder, screen) => {
          expect(effectiveHoldThreshold(screen, setting, decoder)).toBe(setting);
        },
      ),
      { numRuns: 150 },
    );
  });
});
