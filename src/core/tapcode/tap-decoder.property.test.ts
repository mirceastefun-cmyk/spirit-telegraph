// Feature: signal-core, Property 3: Tap-code round-trip
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildTimeline, decodeTimeline, type TimelineDescriptor } from '../signal/signal-event';
import type { CommandName, Token } from '../signal/types';
import { TapDecoder } from './tap-decoder';
import { tapEncode, tapEncodeTimeline } from './tap-encoder';

const tapAlphabetChars: string[] = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const textArb = fc
  .array(fc.constantFrom(...tapAlphabetChars, ' '), { minLength: 1 })
  .map((arr) => arr.join(''));

const timingArb = fc.record({
  knockIntervalMs: fc.integer({ min: 100, max: 300 }),
  groupPauseMs: fc.integer({ min: 400, max: 800 }),
  letterPauseMs: fc.integer({ min: 1000, max: 3000 }),
});

function tokensToString(tokens: readonly Token[]): string {
  return tokens
    .map((t) => (t.kind === 'char' ? t.value : t.kind === 'space' ? ' ' : `<${t.kind}>`))
    .join('');
}

function normalise(text: string): string {
  return text.replace(/ +/g, ' ').trim();
}

describe('TapDecoder properties', () => {
  it('P3: decoding an encoded text returns the normalised original (K -> C)', () => {
    // **Validates: Requirements 8 (R11.3)**
    fc.assert(
      fc.property(textArb, timingArb, (text, timing) => {
        const events = tapEncodeTimeline(text, timing);
        const tokens = decodeTimeline(new TapDecoder(timing), events);
        const decoded = normalise(tokensToString(tokens));
        return decoded === normalise(text.toUpperCase().replace(/K/g, 'C'));
      }),
      { numRuns: 100 },
    );
  });

  // Feature: signal-core, Property 10: Tap command decoding
  it('P10: row-6 groups decode to commands and 8+ pulses decode to HELP', () => {
    // **Validates: Requirements 8.5a, 8.6a** (implements R11.10)
    const expected: Record<number, CommandName> = {
      1: 'SPACE',
      2: 'BACKSPACE',
      3: 'SPEAK',
      4: 'ACCEPT_SUGGESTION',
      5: 'NEXT_SUGGESTION',
    };
    const pulse = (dt: number): TimelineDescriptor => ({ type: 'pulse', dt, source: 'knock' });
    fc.assert(
      fc.property(
        timingArb,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 8, max: 15 }),
        (timing, col, helpCount) => {
          // Final gap stays below two letter thresholds so no trailing space token is emitted.
          const finalGap = timing.letterPauseMs;

          const descriptors: TimelineDescriptor[] = [];
          for (let i = 0; i < 6; i++) descriptors.push(pulse(i === 0 ? 0 : timing.knockIntervalMs));
          for (let i = 0; i < col; i++) {
            descriptors.push(pulse(i === 0 ? timing.groupPauseMs : timing.knockIntervalMs));
          }
          const cmdTokens = decodeTimeline(
            new TapDecoder(timing),
            buildTimeline(descriptors),
            finalGap,
          );
          if (cmdTokens.length !== 1) return false;
          const tok = cmdTokens[0]!;
          if (tok.kind !== 'command' || tok.name !== expected[col]) return false;

          const help: TimelineDescriptor[] = [];
          for (let i = 0; i < helpCount; i++) help.push(pulse(i === 0 ? 0 : timing.knockIntervalMs));
          const helpTokens = decodeTimeline(new TapDecoder(timing), buildTimeline(help), finalGap);
          const h = helpTokens[0];
          return helpTokens.length === 1 && h?.kind === 'command' && h.name === 'HELP';
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Adversarial properties (QA pass). Decoder is driven only by feed/tick.
// ---------------------------------------------------------------------------

type TapEvent = Parameters<TapDecoder['feed']>[0];

const knockEvent = (t: number): TapEvent => ({ type: 'pulse', t, source: 'knock', channel: 0 });

/** Proportional timing so that +-15% jitter can never blur two clusters. */
const proportionalTimingArb = fc.integer({ min: 100, max: 500 }).map((k) => ({
  knockIntervalMs: k,
  groupPauseMs: 3 * k,
  letterPauseMs: 9 * k,
}));

const wildTapEventArb = (timeArb: fc.Arbitrary<number>): fc.Arbitrary<TapEvent> =>
  fc.record({
    type: fc.constantFrom('down', 'up', 'pulse', 'pulse', 'pulse'),
    t: timeArb,
    source: fc.constantFrom('switch', 'blink', 'knock', 'knock', 'knock'),
    channel: fc.constantFrom(0, 1),
  }) as fc.Arbitrary<TapEvent>;

type TapOp = { op: 'feed'; ev: TapEvent } | { op: 'tick'; t: number };

const tapOpsArb = (timeArb: fc.Arbitrary<number>): fc.Arbitrary<TapOp[]> =>
  fc.array(
    fc.oneof(
      wildTapEventArb(timeArb).map((ev): TapOp => ({ op: 'feed', ev })),
      timeArb.map((t): TapOp => ({ op: 'tick', t })),
    ),
    { maxLength: 80 },
  );

function runTapOps(d: TapDecoder, ops: readonly TapOp[]): Token[] {
  const out: Token[] = [];
  for (const o of ops) out.push(...(o.op === 'feed' ? d.feed(o.ev) : d.tick(o.t)));
  return out;
}

const tapConfigArb = fc.record({
  knockIntervalMs: fc.integer({ min: 1, max: 9000 }),
  groupPauseMs: fc.integer({ min: 1, max: 9000 }),
  letterPauseMs: fc.integer({ min: 1, max: 9000 }),
});

describe('TapDecoder adversarial properties', () => {
  it('T1: never throws on arbitrary mixed events and ticks, even with odd configs', () => {
    fc.assert(
      fc.property(
        tapConfigArb,
        tapOpsArb(fc.integer({ min: -1000, max: 200000 })),
        (config, ops) => {
          const tokens = runTapOps(new TapDecoder(config), ops);
          return tokens.every((t) => ['char', 'command', 'space', 'unknown'].includes(t.kind));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('T2: never throws on NaN/Infinity timestamps', () => {
    const wild = fc.oneof(
      fc.integer({ min: -1000, max: 5000 }),
      fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
    );
    fc.assert(
      fc.property(tapOpsArb(wild), (ops) => {
        runTapOps(new TapDecoder(), ops);
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('T3: is deterministic', () => {
    fc.assert(
      fc.property(tapConfigArb, tapOpsArb(fc.integer({ min: 0, max: 20000 })), (config, ops) => {
        expect(runTapOps(new TapDecoder(config), ops)).toEqual(
          runTapOps(new TapDecoder(config), ops),
        );
      }),
      { numRuns: 200 },
    );
  });

  it('T4: extra ticks between pulses never change the token stream', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 4000 }), { minLength: 1, maxLength: 40 }),
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 40, maxLength: 40 }),
        (gaps, fractions) => {
          const times: number[] = [];
          gaps.reduce((acc, g) => {
            times.push(acc + g);
            return acc + g;
          }, 0);
          const baseline = decodeTimeline(new TapDecoder(), times.map(knockEvent));

          const d = new TapDecoder();
          const tokens: Token[] = [];
          let prev = 0;
          times.forEach((t, i) => {
            tokens.push(...d.tick(prev + Math.floor(fractions[i]! * (t - prev))));
            tokens.push(...d.tick(t));
            tokens.push(...d.feed(knockEvent(t)));
            prev = t;
          });
          tokens.push(...d.tick(prev + 30000));
          expect(tokens).toEqual(baseline);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('T5: every (row, col) knock pair decodes to exactly the grid meaning; only 8+ knocks mean HELP', () => {
    const symbolArb = fc.record({
      r: fc.integer({ min: 1, max: 7 }),
      c: fc.integer({ min: 0, max: 7 }),
    });
    const expectedFor = (r: number, c: number): Token => {
      if (r >= 1 && r <= 5 && c >= 1 && c <= 5) {
        return { kind: 'char', value: 'ABCDEFGHIJLMNOPQRSTUVWXYZ'[(r - 1) * 5 + (c - 1)]! };
      }
      if (r === 6 && c >= 1 && c <= 5) {
        const names = ['SPACE', 'BACKSPACE', 'SPEAK', 'ACCEPT_SUGGESTION', 'NEXT_SUGGESTION'] as const;
        return { kind: 'command', name: names[c - 1]! };
      }
      return { kind: 'unknown' };
    };
    fc.assert(
      fc.property(proportionalTimingArb, fc.array(symbolArb, { minLength: 1, maxLength: 8 }), (timing, symbols) => {
        const events: TapEvent[] = [];
        let t = 0;
        const group = (n: number): void => {
          for (let i = 0; i < n; i++) {
            if (i > 0) t += timing.knockIntervalMs;
            events.push(knockEvent(t));
          }
        };
        symbols.forEach(({ r, c }, i) => {
          if (i > 0) t += timing.letterPauseMs;
          group(r);
          if (c > 0) {
            t += timing.groupPauseMs;
            group(c);
          }
        });
        const tokens = decodeTimeline(new TapDecoder(timing), events).filter((x) => x.kind !== 'space');
        expect(tokens).toEqual(symbols.map(({ r, c }) => expectedFor(r, c)));
      }),
      { numRuns: 200 },
    );
  });

  it('T6: never emits a char, command or unknown token before the inter-letter pause elapses', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 5 }), (r, c) => {
        // Defaults: knock 200, group 600, letter 1800 -> inter-letter threshold 1200.
        const d = new TapDecoder();
        const out: Token[] = [];
        let t = 0;
        for (let i = 0; i < r; i++, t += 200) out.push(...d.feed(knockEvent(t)));
        t += 400;
        for (let i = 0; i < c; i++, t += 200) out.push(...d.feed(knockEvent(t)));
        const last = t - 200;
        out.push(...d.tick(last + 1), ...d.tick(last + 600), ...d.tick(last + 1199));
        return out.length === 0;
      }),
      { numRuns: 100 },
    );
  });

  it('T7: a burst of 8 to 40 knocks yields exactly one HELP, and the next letter still decodes', () => {
    fc.assert(
      fc.property(proportionalTimingArb, fc.integer({ min: 8, max: 40 }), (timing, n) => {
        const events: TapEvent[] = [];
        let t = 0;
        for (let i = 0; i < n; i++, t += timing.knockIntervalMs) events.push(knockEvent(t));
        t += timing.letterPauseMs - timing.knockIntervalMs;
        events.push(knockEvent(t)); // row 1 of A
        t += timing.groupPauseMs;
        events.push(knockEvent(t)); // col 1 of A
        const tokens = decodeTimeline(new TapDecoder(timing), events).filter((x) => x.kind !== 'space');
        expect(tokens).toEqual([
          { kind: 'command', name: 'HELP' },
          { kind: 'char', value: 'A' },
        ]);
      }),
      { numRuns: 100 },
    );
  });

  it('T8: round-trips with independent +-15% jitter on every gap', () => {
    const jitterArb = fc.array(fc.double({ min: 0.85, max: 1.15, noNaN: true }), {
      minLength: 256,
      maxLength: 256,
    });
    fc.assert(
      fc.property(textArb, proportionalTimingArb, jitterArb, (text, timing, jitters) => {
        const events = tapEncodeTimeline(text, timing);
        let prevOrig = 0;
        let cursor = 0;
        const jittered = events.map((e, i) => {
          cursor += Math.round((e.t - prevOrig) * jitters[i % jitters.length]!);
          prevOrig = e.t;
          return { ...e, t: cursor };
        });
        const tokens = decodeTimeline(new TapDecoder(timing), jittered);
        expect(normalise(tokensToString(tokens))).toBe(
          normalise(text.toUpperCase().replace(/K/g, 'C')),
        );
      }),
      { numRuns: 200 },
    );
  });

  it('T9: K and C are indistinguishable on the wire and the decoder never emits K', () => {
    fc.assert(
      fc.property(textArb, timingArb, (text, timing) => {
        const asC = text.toUpperCase().replace(/K/g, 'C');
        expect(tapEncodeTimeline(text, timing)).toEqual(tapEncodeTimeline(asC, timing));
        const tokens = decodeTimeline(new TapDecoder(timing), tapEncodeTimeline(text, timing));
        expect(tokens.some((t) => t.kind === 'char' && t.value === 'K')).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('T10: tick is idempotent at one instant', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 3000 }), { minLength: 1, maxLength: 30 }),
        fc.integer({ min: 0, max: 20000 }),
        (gaps, extra) => {
          const d = new TapDecoder();
          let t = 0;
          for (const g of gaps) {
            t += g;
            d.tick(t);
            d.feed(knockEvent(t));
          }
          d.tick(t + extra);
          return d.tick(t + extra).length === 0;
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('Tap encoder Unicode handling', () => {
  it('U1: tapEncode only maps ASCII letters', () => {
    fc.assert(
      fc.property(fc.fullUnicodeString({ maxLength: 40 }), (text) => {
        const ascii = [...text].filter((ch) => /^[A-Za-z]$/.test(ch)).length;
        expect(tapEncode(text)).toHaveLength(ascii);
      }),
      { numRuns: 200 },
    );
  });

  // Cause: tapPattern uses String#toUpperCase, which folds U+017F (long s) to 'S' and
  // U+0131 (dotless i) to 'I', so non-alphabet characters are encoded as letters.
  it('U2: regression: long s and dotless i are not tap-code letters', () => {
    expect(tapEncode('\u017F')).toEqual([]);
    expect(tapEncode('\u0131')).toEqual([]);
  });

  it('U3: Romanian diacritics (comma-below and cedilla forms) are skipped, not mapped to base letters', () => {
    expect(tapEncode('ăâîșțĂÂÎȘȚşţŞŢ')).toEqual([]);
  });
});



