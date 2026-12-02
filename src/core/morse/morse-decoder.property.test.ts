import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildTimeline, decodeTimeline } from '../signal/signal-event';
import type { Token } from '../signal/types';
import { MORSE_ALPHABET, morsePattern } from './morse-alphabet';
import { MorseDecoder } from './morse-decoder';
import { morseEncode } from './morse-encoder';

const morseAlphabetChars: string[] = [...MORSE_ALPHABET.keys()];

const textArb = fc
  .array(fc.constantFrom(...morseAlphabetChars, ' '), { minLength: 1 })
  .map((arr) => arr.join(''));
const unitArb = fc.integer({ min: 40, max: 3000 });

function tokensToString(tokens: readonly Token[]): string {
  return tokens
    .map((t) => (t.kind === 'char' ? t.value : t.kind === 'space' ? ' ' : `<${t.kind}>`))
    .join('');
}

function normalise(text: string): string {
  return text.toUpperCase().replace(/ +/g, ' ').trim();
}

describe('MorseDecoder properties', () => {
  // Feature: signal-core, Property 1: Morse round-trip
  it('P1: decoding an encoded text returns the normalised original', () => {
    // **Validates: Requirements 3, 4 (R11.1)**
    fc.assert(
      fc.property(textArb, unitArb, (text, unitMs) => {
        const events = morseEncode(text, unitMs, 'switch');
        const tokens = decodeTimeline(new MorseDecoder({ initialUnitMs: unitMs }), events);
        const decoded = tokensToString(tokens).trim();
        return decoded === normalise(text);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: signal-core, Property 2: Jitter tolerance
  it('P2: decoding survives �25% independent jitter on every press and silence', () => {
    // **Validates: Requirements 6 (R11.2)**
    const jitterArb = fc.array(fc.double({ min: 0.75, max: 1.25, noNaN: true }), {
      minLength: 512,
      maxLength: 512,
    });
    fc.assert(
      fc.property(textArb, unitArb, jitterArb, (text, unitMs, jitters) => {
        const events = morseEncode(text, unitMs, 'switch');
        const descriptors = events.map((e, i) => {
          const prev = i === 0 ? e.t : events[i - 1]!.t;
          const dt = Math.max(0, Math.round((e.t - prev) * jitters[i % jitters.length]!));
          return { type: e.type, dt, source: e.source, channel: e.channel };
        });
        const jittered = buildTimeline(descriptors, 0);
        const tokens = decodeTimeline(new MorseDecoder({ initialUnitMs: unitMs }), jittered);
        return tokensToString(tokens).trim() === normalise(text);
      }),
      { numRuns: 100 },
    );
  });
});

describe('MorseDecoder speed-range jitter property', () => {
  // Feature: speak-fixes, Property 11: Morse decoding tolerates jitter at any typing speed in range
  it('P11: decodes "HELLO WORLD" at any speed in [60, 600] ms with 10% jitter on every press and gap', () => {
    // **Validates: Requirements 1.27**
    const speedArb = fc.integer({ min: 60, max: 600 });
    const jitterArb = fc.array(fc.double({ min: 0.9, max: 1.1, noNaN: true }), {
      minLength: 128,
      maxLength: 128,
    });
    fc.assert(
      fc.property(speedArb, jitterArb, (unitMs, jitters) => {
        const events = morseEncode('HELLO WORLD', unitMs, 'switch');
        const descriptors = events.map((e, i) => {
          const prev = i === 0 ? e.t : events[i - 1]!.t;
          return {
            type: e.type,
            dt: Math.round((e.t - prev) * jitters[i % jitters.length]!),
            source: e.source,
            channel: e.channel,
          };
        });
        const tokens = decodeTimeline(
          new MorseDecoder({ initialUnitMs: unitMs }),
          buildTimeline(descriptors, 0),
        );
        return tokensToString(tokens).trim() === 'HELLO WORLD';
      }),
      { numRuns: 150 },
    );
  });
});

describe('MorseDecoder no-phantom-letter property', () => {
  // Feature: signal-core, Property 4: No phantom letters before letter gap
  it('P4: no char or command token is emitted before the letter gap elapses', () => {
    // **Validates: Requirements 4.7 (R11.4)**
    fc.assert(
      fc.property(unitArb, fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }), (unitMs, isDash) => {
        const decoder = new MorseDecoder({ initialUnitMs: unitMs });
        const fed: Token[] = [];
        let t = 0;
        let lastUpAt = 0;
        for (const dash of isDash) {
          fed.push(...decoder.feed({ type: 'down', t, source: 'switch', channel: 0 }));
          t += dash ? 3 * unitMs : unitMs;
          fed.push(...decoder.feed({ type: 'up', t, source: 'switch', channel: 0 }));
          lastUpAt = t;
          t += unitMs;
        }
        const ticked = decoder.tick(lastUpAt + decoder.thresholds.letterGapMin - 1);
        return fed.length === 0 && ticked.length === 0;
      }),
      { numRuns: 100 },
    );
  });
});

describe('MorseDecoder HELP trigger property', () => {
  // Feature: signal-core, Property 6: HELP trigger correctness
  it('P6: continuous SOS fires HELP once; separated SOS decodes as S, O, S', () => {
    // **Validates: Requirements 7.6, 7.7 (R11.6)**
    fc.assert(
      fc.property(unitArb, (unitMs) => {
        const descriptors: { type: 'down' | 'up'; dt: number; source: 'switch' }[] = [];
        const presses = [1, 1, 1, 3, 3, 3, 1, 1, 1];
        presses.forEach((units, i) => {
          descriptors.push({ type: 'down', dt: i === 0 ? 0 : unitMs, source: 'switch' });
          descriptors.push({ type: 'up', dt: units * unitMs, source: 'switch' });
        });
        const events = buildTimeline(descriptors, 0);
        // The trailing word-gap `space` from decodeTimeline's final tick is expected, so drop it.
        const tokens = decodeTimeline(new MorseDecoder({ initialUnitMs: unitMs }), events).filter(
          (t) => t.kind !== 'space',
        );
        return (
          tokens.length === 1 &&
          tokens[0]!.kind === 'command' &&
          (tokens[0] as { name: string }).name === 'HELP'
        );
      }),
      { numRuns: 100 },
    );

    const separate = decodeTimeline(
      new MorseDecoder({ initialUnitMs: 100 }),
      morseEncode('SOS', 100, 'switch'),
    ).filter((t) => t.kind !== 'space');
    expect(separate).toEqual([
      { kind: 'char', value: 'S' },
      { kind: 'char', value: 'O' },
      { kind: 'char', value: 'S' },
    ]);
  });
});

describe('MorseDecoder tempo drift property', () => {
  // Feature: signal-core, Property 9: Tempo drift correction
  it('P9: decodes every character while the unit drifts up to 5% per character', () => {
    // **Validates: Requirements 6 (R11.9)**
    const driftTextArb = fc
      .array(fc.constantFrom(...morseAlphabetChars), { minLength: 10, maxLength: 20 })
      .map((arr) => arr.join(''));
    const driftArb = fc.array(fc.double({ min: 0.95, max: 1.05, noNaN: true }), {
      minLength: 20,
      maxLength: 20,
    });
    fc.assert(
      fc.property(unitArb, driftTextArb, driftArb, (u0, text, drifts) => {
        const descriptors: { type: 'down' | 'up'; dt: number; source: 'switch' }[] = [];
        let unit = u0;
        [...text].forEach((ch, ci) => {
          const pattern = morsePattern(ch)!;
          const u = Math.round(unit);
          for (let i = 0; i < pattern.length; i++) {
            const gap = i > 0 ? u : ci > 0 ? 3 * u : 0;
            descriptors.push({ type: 'down', dt: gap, source: 'switch' });
            descriptors.push({ type: 'up', dt: (pattern[i] === '-' ? 3 : 1) * u, source: 'switch' });
          }
          unit = Math.min(2 * u0, Math.max(0.5 * u0, unit * drifts[ci]!));
        });
        const events = buildTimeline(descriptors, 0);
        const tokens = decodeTimeline(new MorseDecoder({ initialUnitMs: u0 }), events);
        return tokensToString(tokens).trim() === text.toUpperCase();
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Adversarial properties (QA pass). Decoders are driven only by feed/tick.
// ---------------------------------------------------------------------------

type AdvEvent = Parameters<MorseDecoder['feed']>[0];
type AdvOp = { op: 'feed'; ev: AdvEvent } | { op: 'tick'; t: number };

const advEventArb = (timeArb: fc.Arbitrary<number>): fc.Arbitrary<AdvEvent> =>
  fc.record({
    type: fc.constantFrom('down', 'up', 'pulse'),
    t: timeArb,
    source: fc.constantFrom('switch', 'blink', 'knock'),
    channel: fc.constantFrom(0, 1),
  }) as fc.Arbitrary<AdvEvent>;

const advOpsArb = (timeArb: fc.Arbitrary<number>): fc.Arbitrary<AdvOp[]> =>
  fc.array(
    fc.oneof(
      advEventArb(timeArb).map((ev): AdvOp => ({ op: 'feed', ev })),
      timeArb.map((t): AdvOp => ({ op: 'tick', t })),
    ),
    { maxLength: 60 },
  );

const advConfigArb = fc.record({
  mode: fc.constantFrom('one-switch', 'two-switch'),
  initialUnitMs: unitArb,
  autoWordGap: fc.boolean(),
}) as fc.Arbitrary<ConstructorParameters<typeof MorseDecoder>[0]>;

function runOps(decoder: MorseDecoder, ops: readonly AdvOp[]): Token[] {
  const out: Token[] = [];
  for (const o of ops) {
    out.push(...(o.op === 'feed' ? decoder.feed(o.ev) : decoder.tick(o.t)));
  }
  return out;
}

function tokenIsWellFormed(t: Token): boolean {
  switch (t.kind) {
    case 'char':
      return typeof t.value === 'string' && t.value.length === 1;
    case 'command':
      return typeof t.name === 'string';
    case 'space':
    case 'unknown':
      return true;
    default:
      return false;
  }
}

const finiteTimeArb = fc.integer({ min: -1000, max: 100000 });
const nonFiniteTimeArb = fc.oneof(
  finiteTimeArb,
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0),
);

/** A well-formed press list: gap before each press and the press duration, in ms. */
const pressesArb = fc.array(
  fc.record({ gap: fc.integer({ min: 0, max: 6000 }), dur: fc.integer({ min: 0, max: 4000 }) }),
  { minLength: 1, maxLength: 40 },
);

function pressesToEvents(presses: readonly { gap: number; dur: number }[]): AdvEvent[] {
  const events: AdvEvent[] = [];
  let t = 0;
  for (const p of presses) {
    t += p.gap;
    events.push({ type: 'down', t, source: 'switch', channel: 0 });
    t += p.dur;
    events.push({ type: 'up', t, source: 'switch', channel: 0 });
  }
  return events;
}

describe('MorseDecoder adversarial properties', () => {
  it('A1: never throws and only emits well-formed tokens for arbitrary event/tick soup', () => {
    fc.assert(
      fc.property(advConfigArb, advOpsArb(finiteTimeArb), (config, ops) => {
        const d = new MorseDecoder(config);
        const tokens = runOps(d, ops);
        const th = d.thresholds;
        return (
          tokens.every(tokenIsWellFormed) &&
          Number.isFinite(th.letterGapMin) &&
          th.letterGapMin < th.wordGapMin &&
          th.longHoldMs >= 3000
        );
      }),
      { numRuns: 200 },
    );
  });

  it('A2: never throws on NaN/Infinity/-0 timestamps and keeps thresholds finite', () => {
    fc.assert(
      fc.property(advConfigArb, advOpsArb(nonFiniteTimeArb), (config, ops) => {
        const d = new MorseDecoder(config);
        runOps(d, ops);
        const th = d.thresholds;
        return Object.values(th).every((v) => Number.isFinite(v));
      }),
      { numRuns: 200 },
    );
  });

  it('A3: is deterministic: the same ops on two fresh decoders give identical tokens', () => {
    fc.assert(
      fc.property(advConfigArb, advOpsArb(finiteTimeArb), (config, ops) => {
        const a = runOps(new MorseDecoder(config), ops);
        const b = runOps(new MorseDecoder(config), ops);
        expect(a).toEqual(b);
      }),
      { numRuns: 200 },
    );
  });

  it('A4: never emits more letters than presses, never a letter before the first press ends, never a leading or doubled space', () => {
    fc.assert(
      fc.property(unitArb, pressesArb, fc.boolean(), (unitMs, presses, autoWordGap) => {
        const events = pressesToEvents(presses);
        const d = new MorseDecoder({ initialUnitMs: unitMs, autoWordGap });
        const tokens = decodeTimeline(d, events);
        const letters = tokens.filter((t) => t.kind !== 'space');
        // HELP consumes the buffered presses plus the long one, so the bound is on presses.
        if (letters.length > presses.length) return false;
        if (tokens[0]?.kind === 'space') return false;
        for (let i = 1; i < tokens.length; i++) {
          if (tokens[i]!.kind === 'space' && tokens[i - 1]!.kind === 'space') return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('A5: tick is idempotent: a second tick at the same time returns nothing', () => {
    fc.assert(
      fc.property(unitArb, pressesArb, fc.integer({ min: 0, max: 60000 }), (unitMs, presses, extra) => {
        const events = pressesToEvents(presses);
        const d = new MorseDecoder({ initialUnitMs: unitMs });
        decodeTimeline(d, events, 0);
        const now = events[events.length - 1]!.t + extra;
        d.tick(now);
        return d.tick(now).length === 0;
      }),
      { numRuns: 200 },
    );
  });

  it('A6: extra ticks between events never change the token stream', () => {
    fc.assert(
      fc.property(
        unitArb,
        pressesArb,
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 80, maxLength: 80 }),
        (unitMs, presses, fractions) => {
          const events = pressesToEvents(presses);
          const baseline = decodeTimeline(new MorseDecoder({ initialUnitMs: unitMs }), events);

          const d = new MorseDecoder({ initialUnitMs: unitMs });
          const tokens: Token[] = [];
          let prev = 0;
          events.forEach((ev, i) => {
            tokens.push(...d.tick(prev + Math.floor(fractions[i]! * (ev.t - prev))));
            tokens.push(...d.tick(ev.t));
            tokens.push(...d.feed(ev));
            prev = ev.t;
          });
          tokens.push(...d.tick(prev + 30000));
          expect(tokens).toEqual(baseline);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('A7: tick before any event, and ticks that go backwards in time, emit nothing', () => {
    fc.assert(
      fc.property(unitArb, fc.array(finiteTimeArb, { maxLength: 20 }), (unitMs, times) => {
        const d = new MorseDecoder({ initialUnitMs: unitMs });
        return times.every((t) => d.tick(t).length === 0);
      }),
      { numRuns: 100 },
    );
    fc.assert(
      fc.property(unitArb, fc.integer({ min: 1, max: 100000 }), (unitMs, back) => {
        const d = new MorseDecoder({ initialUnitMs: unitMs });
        d.feed({ type: 'down', t: 100000, source: 'switch', channel: 0 });
        d.feed({ type: 'up', t: 100000 + unitMs, source: 'switch', channel: 0 });
        return d.tick(100000 + unitMs - back).length === 0;
      }),
      { numRuns: 100 },
    );
  });

  it('A8: a long hold fires HELP exactly once, only at longHoldMs, then decoding resumes', () => {
    fc.assert(
      fc.property(unitArb, fc.integer({ min: 0, max: 100000 }), (unitMs, t0) => {
        const d = new MorseDecoder({ initialUnitMs: unitMs });
        const hold = d.thresholds.longHoldMs;
        d.feed({ type: 'down', t: t0, source: 'switch', channel: 0 });
        if (d.tick(t0 + hold - 1).length !== 0) return false;
        const fired = d.tick(t0 + hold);
        if (fired.length !== 1 || fired[0]!.kind !== 'command') return false;
        if (d.tick(t0 + hold + 1).length !== 0) return false;
        if (d.feed({ type: 'up', t: t0 + hold + 5, source: 'switch', channel: 0 }).length !== 0) {
          return false;
        }
        const next = t0 + hold + 5000;
        d.feed({ type: 'down', t: next, source: 'switch', channel: 0 });
        d.feed({ type: 'up', t: next + unitMs, source: 'switch', channel: 0 });
        const after = d.tick(next + unitMs + 30000).filter((t) => t.kind !== 'space');
        return after.length === 1 && after[0]!.kind === 'char' && after[0]!.value === 'E';
      }),
      { numRuns: 100 },
    );
  });

  it('A9: HELP never fires for any encoded text at any tempo, even with 25% jitter', () => {
    const jitterArb = fc.array(fc.double({ min: 0.75, max: 1.25, noNaN: true }), {
      minLength: 64,
      maxLength: 64,
    });
    fc.assert(
      fc.property(textArb, unitArb, jitterArb, (text, unitMs, jitters) => {
        const events = morseEncode(text, unitMs, 'switch');
        const descriptors = events.map((e, i) => {
          const prev = i === 0 ? e.t : events[i - 1]!.t;
          return {
            type: e.type,
            dt: Math.round((e.t - prev) * jitters[i % jitters.length]!),
            source: e.source,
            channel: e.channel,
          };
        });
        const tokens = decodeTimeline(
          new MorseDecoder({ initialUnitMs: unitMs }),
          buildTimeline(descriptors, 0),
        );
        return tokens.every((t) => !(t.kind === 'command' && t.name === 'HELP'));
      }),
      { numRuns: 200 },
    );
  });

  it('A10: two-switch pulses round-trip at any tempo, with either channel assignment', () => {
    fc.assert(
      fc.property(textArb, unitArb, fc.boolean(), (text, unitMs, swapped) => {
        const dotCh = swapped ? 1 : 0;
        const dashCh = swapped ? 0 : 1;
        const events: AdvEvent[] = [];
        let t = 0;
        let started = false;
        let word = false;
        for (const ch of text) {
          if (ch === ' ') {
            word = true;
            continue;
          }
          const pattern = morsePattern(ch)!;
          if (started) t += (word ? 7 : 3) * unitMs;
          started = true;
          word = false;
          for (let i = 0; i < pattern.length; i++) {
            if (i > 0) t += unitMs;
            events.push({
              type: 'pulse',
              t,
              source: 'switch',
              channel: pattern[i] === '.' ? dotCh : dashCh,
            });
          }
        }
        const d = new MorseDecoder({
          mode: 'two-switch',
          dotChannel: dotCh,
          dashChannel: dashCh,
          initialUnitMs: unitMs,
        });
        return tokensToString(decodeTimeline(d, events)).trim() === normalise(text);
      }),
      { numRuns: 200 },
    );
  });
});

describe('MorseDecoder regression: switch bounce / tremor', () => {
  // Cause: AdaptiveTiming.observe accepts any duration >= 0, so presses far below the 40 ms
  // minimum unit are learned as dots. After the warm-up count the dot mean collapses to the
  // 40 ms clamp and letterGapMin drops to 70 ms, so a normal 100 ms inter-element gap now
  // flushes every element as its own letter.
  it('B1: a burst of ten 5 ms bounces does not break later decoding of PARIS at 100 ms', () => {
    const d = new MorseDecoder({ initialUnitMs: 100 });
    let t = 0;
    for (let i = 0; i < 10; i++) {
      d.feed({ type: 'down', t, source: 'switch', channel: 0 });
      d.feed({ type: 'up', t: t + 5, source: 'switch', channel: 0 });
      t += 2000;
    }
    const events = morseEncode('PARIS', 100, 'switch').map((e) => ({ ...e, t: e.t + t }));
    const tokens = decodeTimeline(d, events).filter((x) => x.kind !== 'space');
    expect(tokensToString(tokens).trim()).toMatch(/PARIS$/);
  });
});
