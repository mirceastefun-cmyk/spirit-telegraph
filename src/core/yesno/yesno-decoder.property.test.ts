import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SignalEvent, SignalSource } from '../signal/signal-event';
import type { AnswerToken } from '../signal/types';
import { YesNoDecoder } from './yesno-decoder';

const settleArb = fc.integer({ min: 500, max: 10000 });

const ev = (type: SignalEvent['type'], t: number, source: SignalSource = 'knock'): SignalEvent => ({
  type,
  t,
  source,
  channel: 0,
});

const answerFor = (n: number): AnswerToken | null =>
  n === 1 ? { kind: 'answer', value: 'yes' } : n === 2 ? { kind: 'answer', value: 'no' } : null;

describe('YesNoDecoder adversarial properties', () => {
  it('Y1: never throws, and feed and tick return only yes/no/null, for arbitrary events and ticks', () => {
    const opArb = fc.oneof(
      fc
        .record({
          type: fc.constantFrom('down', 'up', 'pulse'),
          t: fc.integer({ min: -1000, max: 100000 }),
          source: fc.constantFrom('switch', 'blink', 'knock'),
        })
        .map((e) => ({ op: 'feed' as const, e: ev(e.type as SignalEvent['type'], e.t, e.source as SignalSource) })),
      fc.integer({ min: -1000, max: 100000 }).map((t) => ({ op: 'tick' as const, t })),
    );
    fc.assert(
      fc.property(
        settleArb,
        fc.option(fc.constantFrom<SignalSource>('switch', 'blink', 'knock'), { nil: undefined }),
        fc.array(opArb, { maxLength: 60 }),
        (settleMs, source, ops) => {
          const d = new YesNoDecoder({ settleMs, ...(source !== undefined && { source }) });
          for (const o of ops) {
            const r = o.op === 'feed' ? d.feed(o.e) : d.tick(o.t);
            if (r !== null && !(r.kind === 'answer' && (r.value === 'yes' || r.value === 'no'))) {
              return false;
            }
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('Y2: a sequence of separate windows yields one answer per window, in order', () => {
    fc.assert(
      fc.property(
        settleArb,
        fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 12 }),
        fc.integer({ min: 0, max: 5000 }),
        fc.boolean(),
        (settleMs, counts, extraGap, upsBetween) => {
          const d = new YesNoDecoder({ settleMs });
          const answers: AnswerToken[] = [];
          const expected: AnswerToken[] = [];
          let t = 0;
          for (const n of counts) {
            for (let i = 0; i < n; i++) {
              if (i > 0) t += settleMs - 1; // strictly inside the window
              const tk = d.tick(t);
              if (tk) answers.push(tk);
              d.feed(ev('down', t));
              if (upsBetween) d.feed(ev('up', t + 1));
            }
            const exp = answerFor(n);
            if (exp) expected.push(exp);
            t += settleMs + extraGap;
            const tk = d.tick(t);
            if (tk) answers.push(tk);
            t += 1;
          }
          expect(answers).toEqual(expected);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('Y3: the window resolves exactly at settleMs after the last signal, not one ms earlier', () => {
    fc.assert(
      fc.property(settleArb, fc.integer({ min: 0, max: 100000 }), (settleMs, t0) => {
        const d = new YesNoDecoder({ settleMs });
        d.feed(ev('down', t0));
        expect(d.tick(t0 + settleMs - 1)).toBeNull();
        expect(d.tick(t0 + settleMs)).toEqual({ kind: 'answer', value: 'yes' });
        expect(d.tick(t0 + settleMs)).toBeNull();
      }),
      { numRuns: 200 },
    );
  });

  it('Y4: ticking early, late or backwards before a window closes does not lose or duplicate the answer', () => {
    fc.assert(
      fc.property(
        settleArb,
        fc.array(fc.integer({ min: -5000, max: 499 }), { maxLength: 10 }),
        (settleMs, earlyOffsets) => {
          const d = new YesNoDecoder({ settleMs });
          d.feed(ev('down', 1000));
          for (const o of earlyOffsets) expect(d.tick(1000 + o)).toBeNull();
          expect(d.tick(1000 + settleMs)).toEqual({ kind: 'answer', value: 'yes' });
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Y5: source filtering: foreign sources never change the answer', () => {
    fc.assert(
      fc.property(
        settleArb,
        fc.integer({ min: 1, max: 3 }),
        fc.array(fc.constantFrom<SignalSource>('switch', 'blink'), { maxLength: 10 }),
        (settleMs, n, foreign) => {
          const d = new YesNoDecoder({ settleMs, source: 'knock' });
          for (let i = 0; i < n; i++) d.feed(ev('pulse', i * 10, 'knock'));
          foreign.forEach((s, i) => d.feed(ev('pulse', 5 + i, s)));
          expect(d.tick(1000000)).toEqual(answerFor(n));
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Y6: constructor rejects every out-of-range or non-finite settleMs', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -100000, max: 499 }),
          fc.integer({ min: 10001, max: 10000000 }),
          fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
        ),
        (settleMs) => {
          expect(() => new YesNoDecoder({ settleMs })).toThrow(RangeError);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('YesNoDecoder regression: feed without a preceding tick', () => {
  // Cause: feed() never checks the elapsed time, so two signals separated by more than
  // settleMs are merged into one window when the caller did not tick in between.
  // Expected: two separate "yes" windows. Actual: one "no".
  it('R1: signals further apart than settleMs form separate windows even without an intermediate tick', () => {
    const d = new YesNoDecoder({ settleMs: 1500 });
    const answers: AnswerToken[] = [];
    const push = (r: AnswerToken | null): void => {
      if (r) answers.push(r);
    };
    push(d.feed(ev('down', 0)));
    push(d.feed(ev('down', 20000)));
    push(d.tick(30000));
    expect(answers).toEqual([
      { kind: 'answer', value: 'yes' },
      { kind: 'answer', value: 'yes' },
    ]);
  });
});

