import fc from "fast-check";
import { describe, it } from "vitest";
import {
  KnockDetector,
  MINIMUM_LEVEL,
  type Sensitivity,
} from "./knock-detector";

const sensitivityArb = fc.constantFrom<Sensitivity>("low", "medium", "high");

/**
 * Property 3: Sub-threshold noise never knocks
 * **Validates: Requirements 3.4, 3.7**
 */
describe("KnockDetector: sub-threshold noise", () => {
  it("levels at or below MINIMUM_LEVEL never yield events", () => {
    fc.assert(
      fc.property(
        sensitivityArb,
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 1, max: 50 }),
        fc.array(fc.double({ min: 0, max: MINIMUM_LEVEL, noNaN: true }), {
          minLength: 1,
          maxLength: 200,
        }),
        (sensitivity, startT, stepMs, levels) => {
          const detector = new KnockDetector({ sensitivity });
          let t = startT;
          for (const level of levels) {
            if (detector.feed(level, t) !== null) return false;
            t += stepMs;
          }
          return true;
        },
      ),
      { numRuns: 150, verbose: true },
    );
  });

  it("levels never exceeding the current Onset_Threshold never yield events", () => {
    fc.assert(
      fc.property(
        sensitivityArb,
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 1, max: 50 }),
        // Fraction of the current threshold used for each sample (1 = exactly at it).
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
          minLength: 1,
          maxLength: 200,
        }),
        (sensitivity, startT, stepMs, fractions) => {
          const detector = new KnockDetector({ sensitivity });
          let t = startT;
          for (const f of fractions) {
            const level = Math.min(1, f * detector.threshold);
            if (level > detector.threshold) continue;
            if (detector.feed(level, t) !== null) return false;
            t += stepMs;
          }
          return true;
        },
      ),
      { numRuns: 150, verbose: true },
    );
  });
});
