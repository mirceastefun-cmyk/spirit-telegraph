import fc from "fast-check";
import { describe, it } from "vitest";
import {
  KnockDetector,
  MINIMUM_LEVEL,
  type Sensitivity,
} from "./knock-detector";

const REFRACTORY_MS = 150;
const QUIET_MAX = MINIMUM_LEVEL / 2;

const knockArb = fc.record({
  // Gap from the previous knock (or the end of the lead-in) to this knock.
  gapMs: fc.integer({ min: 250, max: 2000 }),
  peak: fc.double({ min: 0.3, max: 1, noNaN: true }),
  ringing: fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
    minLength: 0,
    maxLength: 12,
  }),
  quiet: fc.double({ min: 0, max: QUIET_MAX, noNaN: true }),
});

const scenarioArb = fc.record({
  sensitivity: fc.constantFrom<Sensitivity>("low", "medium", "high"),
  startT: fc.integer({ min: 0, max: 100_000 }),
  stepMs: fc.integer({ min: 5, max: 30 }),
  leadIn: fc.array(fc.double({ min: 0, max: QUIET_MAX, noNaN: true }), {
    minLength: 5,
    maxLength: 40,
  }),
  knocks: fc.array(knockArb, { minLength: 1, maxLength: 10 }),
});

/**
 * Property 2: Well-separated knocks yield one event each
 * **Validates: Requirements 3.1, 3.2, 3.3, 12.1**
 */
describe("KnockDetector: n well-separated knocks", () => {
  it("yields exactly n pulses at the knock timestamps", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const detector = new KnockDetector({ sensitivity: s.sensitivity });
        const pulses: number[] = [];
        const record = (level: number, t: number): void => {
          const e = detector.feed(level, t);
          if (e) pulses.push(e.t);
        };

        // Prime the noise floor with quiet samples.
        let t = s.startT;
        for (const level of s.leadIn) {
          record(level, t);
          t += s.stepMs;
        }

        const expected: number[] = [];
        let lastEnd = t;
        for (const k of s.knocks) {
          const knockT = lastEnd + k.gapMs;
          expected.push(knockT);
          record(k.peak, knockT);

          // Decaying ringing strictly inside the refractory window.
          let level = k.peak;
          for (let i = 0; i < k.ringing.length; i++) {
            const rt = knockT + (i + 1) * s.stepMs;
            if (rt >= knockT + REFRACTORY_MS) break;
            level *= k.ringing[i] as number;
            record(level, rt);
          }

          // Quiet right when the refractory period ends.
          record(k.quiet, knockT + REFRACTORY_MS);
          lastEnd = knockT;
        }

        return (
          pulses.length === expected.length &&
          pulses.every((p, i) => p === expected[i])
        );
      }),
      { numRuns: 150, verbose: true },
    );
  });
});
