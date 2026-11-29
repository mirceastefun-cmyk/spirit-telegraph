import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AdaptiveTiming } from './adaptive-timing';

const unitArb = fc.integer({ min: 40, max: 3000 });
const durationArb = fc.oneof(
  fc.integer({ min: -5000, max: 20000 }),
  fc.double({ min: -1e9, max: 1e9 }),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, 0),
);
const configArb = fc
  .record({
    initialUnitMs: unitArb,
    letterGapFactor: fc.double({ min: 1.5, max: 6, noNaN: true }),
    wordGapFactor: fc.double({ min: 3, max: 12, noNaN: true }),
    alpha: fc.double({ min: 0.05, max: 0.5, noNaN: true }),
    warmUpCount: fc.integer({ min: 2, max: 20 }),
  })
  .filter((c) => c.wordGapFactor > c.letterGapFactor);

describe('AdaptiveTiming adversarial properties', () => {
  it('keeps every invariant after any sequence of durations, including NaN, Infinity and negatives', () => {
    fc.assert(
      fc.property(configArb, fc.array(durationArb, { maxLength: 80 }), (config, durations) => {
        const timing = new AdaptiveTiming(config);
        let lastCount = 0;
        for (const d of durations) {
          timing.observe(d);
          const th = timing.thresholds;
          if (!(timing.dotMean >= 40 && timing.dotMean <= 3000)) return false;
          if (!(timing.dashMean >= 2 * timing.dotMean - 1e-9)) return false;
          if (!Object.values(th).every(Number.isFinite)) return false;
          if (!(th.longHoldMs >= 3000)) return false;
          if (!(th.letterGapMin < th.wordGapMin)) return false;
          if (!(th.dotDashThreshold > 0)) return false;
          if (timing.count < lastCount || timing.count > lastCount + 1) return false;
          lastCount = timing.count;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('is deterministic and reset() restores the exact initial thresholds', () => {
    fc.assert(
      fc.property(configArb, fc.array(durationArb, { maxLength: 40 }), (config, durations) => {
        const a = new AdaptiveTiming(config);
        const b = new AdaptiveTiming(config);
        const fresh = a.thresholds;
        for (const d of durations) {
          a.observe(d);
          b.observe(d);
        }
        expect(a.thresholds).toEqual(b.thresholds);
        a.reset();
        expect(a.thresholds).toEqual(fresh);
        expect(a.count).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it('discards presses at or beyond longHoldMs without changing state', () => {
    fc.assert(
      fc.property(configArb, fc.double({ min: 0, max: 1e6, noNaN: true }), (config, extra) => {
        const timing = new AdaptiveTiming(config);
        const before = timing.thresholds;
        timing.observe(before.longHoldMs + extra);
        expect(timing.thresholds).toEqual(before);
        expect(timing.count).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects out-of-range and non-finite constructor arguments', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -1000, max: 39 }),
          fc.integer({ min: 3001, max: 100000 }),
          fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
        ),
        (initialUnitMs) => {
          expect(() => new AdaptiveTiming({ initialUnitMs })).toThrow(RangeError);
        },
      ),
      { numRuns: 100 },
    );
  });
});
