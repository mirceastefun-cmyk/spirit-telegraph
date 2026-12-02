import fc from 'fast-check';
import { describe, it } from 'vitest';
import { HelpKnockDetector } from './help-knock-detector';

/** Minimum gap that ends a Help run (R11.2). */
const HELP_GAP_MS = 600;

describe('HelpKnockDetector with Yes/No answers', () => {
  it('Property 10: answering Yes/No by knock never raises Help', () => {
    // Answers are 1 or 2 knocks; between answers the pause is at least the larger of the
    // Help gap (600 ms) and the YesNoDecoder settle window (500..10000 ms, default 1500).
    const answerArb = fc.record({
      intraGap: fc.integer({ min: 0, max: 10000 }),
      knocks: fc.constantFrom(1, 2),
    });
    const scenarioArb = fc.record({
      settleMs: fc.integer({ min: 500, max: 10000 }),
      answers: fc.array(answerArb, { minLength: 1, maxLength: 30 }),
      extraPauses: fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 30, maxLength: 30 }),
      start: fc.integer({ min: 0, max: 100000 }),
    });

    fc.assert(
      fc.property(scenarioArb, ({ settleMs, answers, extraPauses, start }) => {
        const detector = new HelpKnockDetector();
        const minPause = Math.max(HELP_GAP_MS, settleMs);
        let t = start;
        for (const [i, answer] of answers.entries()) {
          if (i > 0) t += minPause + (extraPauses[i] ?? 0);
          for (let k = 0; k < answer.knocks; k++) {
            if (k > 0) t += answer.intraGap;
            if (detector.feed(t)) return false;
          }
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });
});
