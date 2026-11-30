import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LongHoldDetector } from './long-hold-detector';

/**
 * Property 7: Long hold fires once per qualifying press, at the configured threshold
 * **Validates: Requirements 9.1**
 */
describe('LongHoldDetector timing properties', () => {
  it('Property 7: false before downAt + longHoldMs, true on the first tick at/after it, at most once per press', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1500, max: 10000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.array(fc.integer({ min: 0, max: 30000 }), { minLength: 1, maxLength: 40 }),
        (longHoldMs, downAt, offsets) => {
          const detector = new LongHoldDetector({ longHoldMs });
          detector.feed({ type: 'down', t: downAt, source: 'switch', channel: 0 });

          // Ticks in chronological order, as a real clock would deliver them.
          const ticks = [...offsets].sort((a, b) => a - b).map((o) => downAt + o);
          const firstQualifying = ticks.findIndex((t) => t >= downAt + longHoldMs);

          const results = ticks.map((t) => detector.tick(t));

          results.forEach((fired, i) => {
            expect(fired).toBe(i === firstQualifying);
          });
          expect(results.filter(Boolean).length).toBe(firstQualifying === -1 ? 0 : 1);
        },
      ),
      { numRuns: 150, verbose: true },
    );
  });

  it('Property 7: a new press after release fires again, once', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1500, max: 10000 }), fc.integer({ min: 0, max: 100000 }), (longHoldMs, start) => {
        const detector = new LongHoldDetector({ longHoldMs });
        let fires = 0;
        let t = start;
        for (let press = 0; press < 3; press++) {
          detector.feed({ type: 'down', t, source: 'switch', channel: 0 });
          expect(detector.tick(t + longHoldMs - 1)).toBe(false);
          if (detector.tick(t + longHoldMs)) fires++;
          expect(detector.tick(t + longHoldMs + 1)).toBe(false);
          t += longHoldMs + 10;
          detector.feed({ type: 'up', t, source: 'switch', channel: 0 });
          t += 10;
        }
        expect(fires).toBe(3);
      }),
      { numRuns: 100, verbose: true },
    );
  });
});
