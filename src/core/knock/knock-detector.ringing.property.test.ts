import fc from "fast-check";
import { describe, it } from "vitest";
import {
  KnockDetector,
  MINIMUM_LEVEL,
  type Sensitivity,
} from "./knock-detector";

const REFRACTORY_MS = 150;
const QUIET_MAX = MINIMUM_LEVEL / 2;

const sensitivityArb = fc.constantFrom<Sensitivity>("low", "medium", "high");

const scenarioArb = fc.record({
  sensitivity: sensitivityArb,
  startT: fc.integer({ min: 0, max: 100_000 }),
  stepMs: fc.integer({ min: 5, max: 30 }),
  // Steady low noise that lets the Noise_Floor settle (below MINIMUM_LEVEL).
  leadIn: fc.array(fc.double({ min: 0, max: QUIET_MAX, noNaN: true }), {
    minLength: 5,
    maxLength: 60,
  }),
  peak: fc.double({ min: 0.3, max: 1, noNaN: true }),
  // Decaying ringing: each sample is a fraction of the previous one.
  ringing: fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
    minLength: 0,
    maxLength: 12,
  }),
  tail: fc.array(fc.double({ min: 0, max: QUIET_MAX, noNaN: true }), {
    minLength: 0,
    maxLength: 30,
  }),
});

/**
 * Property 1: One knock, with or without ringing, yields exactly one Knock_Event
 * **Validates: Requirements 3.1, 3.2, 3.3, 12.1**
 */
describe("KnockDetector: one knock with ringing", () => {
  it("yields exactly one Knock_Event", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const detector = new KnockDetector({ sensitivity: s.sensitivity });
        const events: unknown[] = [];
        let t = s.startT;

        for (const level of s.leadIn) {
          const e = detector.feed(level, t);
          if (e) events.push(e);
          t += s.stepMs;
        }

        const knockT = t;
        const first = detector.feed(s.peak, knockT);
        if (first) events.push(first);

        // Decaying ringing, kept strictly inside the refractory window.
        let level = s.peak;
        let rt = knockT;
        for (const decay of s.ringing) {
          rt += s.stepMs;
          if (rt >= knockT + REFRACTORY_MS) break;
          level *= decay;
          const e = detector.feed(level, rt);
          if (e) events.push(e);
        }

        // Quiet after the refractory period ends.
        let qt = knockT + REFRACTORY_MS;
        for (const q of s.tail) {
          const e = detector.feed(q, qt);
          if (e) events.push(e);
          qt += s.stepMs;
        }

        return events.length === 1 && first?.t === knockT;
      }),
      { numRuns: 150, verbose: true },
    );
  });
});
