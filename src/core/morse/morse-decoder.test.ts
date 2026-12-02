import { describe, expect, it } from 'vitest';
import { buildTimeline, decodeTimeline, type SignalEvent } from '@/core/signal/signal-event';
import type { Token } from '@/core/signal/types';
import { MorseDecoder } from './morse-decoder';
import { morsePattern } from './morse-alphabet';

const down = (t: number): SignalEvent => ({ type: 'down', t, source: 'switch', channel: 0 });
const up = (t: number): SignalEvent => ({ type: 'up', t, source: 'switch', channel: 0 });

/** Presses starting at `start` with the given durations, 100 ms apart. Returns last up time. */
function press(d: MorseDecoder, start: number, durations: number[]): { tokens: Token[]; end: number } {
  const tokens: Token[] = [];
  let t = start;
  for (const dur of durations) {
    tokens.push(...d.feed(down(t)));
    t += dur;
    tokens.push(...d.feed(up(t)));
    t += 100;
  }
  return { tokens, end: t - 100 };
}

// initialUnitMs 100: dotDash ~173, letterGapMin 175, wordGapMin 450, longHold 3000.
const make = (autoWordGap = true): MorseDecoder => new MorseDecoder({ initialUnitMs: 100, autoWordGap });

describe('MorseDecoder (one-switch)', () => {
  it('decodes a single dot to E', () => {
    const d = make();
    const { end } = press(d, 0, [100]);
    expect(d.tick(end + 175)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('decodes a single dash to T', () => {
    const d = make();
    const { end } = press(d, 0, [300]);
    expect(d.tick(end + 175)).toEqual([{ kind: 'char', value: 'T' }]);
  });

  it('decodes dot-dash to A', () => {
    const d = make();
    const { end } = press(d, 0, [100, 300]);
    expect(d.tick(end + 200)).toEqual([{ kind: 'char', value: 'A' }]);
  });

  it('does not flush before the letter gap', () => {
    const d = make();
    const { end } = press(d, 0, [100]);
    expect(d.tick(end + 174)).toEqual([]);
  });

  it('emits a space on tick at the word gap, after the char', () => {
    const d = make();
    const { end } = press(d, 0, [100]);
    expect(d.tick(end + 450)).toEqual([{ kind: 'char', value: 'E' }, { kind: 'space' }]);
  });

  it('emits a space at the word gap even if the letter was flushed earlier', () => {
    const d = make();
    const { end } = press(d, 0, [100]);
    expect(d.tick(end + 200)).toEqual([{ kind: 'char', value: 'E' }]);
    expect(d.tick(end + 500)).toEqual([{ kind: 'space' }]);
  });

  it('dedups the word-gap space across ticks', () => {
    const d = make();
    const { end } = press(d, 0, [100]);
    const all = [...d.tick(end + 450), ...d.tick(end + 600), ...d.tick(end + 5000)];
    expect(all.filter((x) => x.kind === 'space')).toHaveLength(1);
  });

  it('autoWordGap: false suppresses the space', () => {
    const d = make(false);
    const { end } = press(d, 0, [100]);
    expect(d.tick(end + 5000)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('flushes on the next press without tick (EE, not I)', () => {
    const d = make();
    const first = press(d, 0, [100]);
    const second = press(d, first.end + 200, [100]);
    expect(second.tokens).toEqual([{ kind: 'char', value: 'E' }]);
    expect(d.tick(second.end + 200)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('keeps accumulating when the next press comes before the letter gap', () => {
    const d = make();
    const first = press(d, 0, [100]);
    const second = press(d, first.end + 100, [100]);
    expect(second.tokens).toEqual([]);
    expect(d.tick(second.end + 200)).toEqual([{ kind: 'char', value: 'I' }]);
  });

  it('emits a space on the next press after a word gap', () => {
    const d = make();
    const first = press(d, 0, [100]);
    const second = press(d, first.end + 500, [100]);
    expect(second.tokens).toEqual([{ kind: 'char', value: 'E' }, { kind: 'space' }]);
  });

  it('emits HELP on long hold and ignores the ending up', () => {
    const d = make();
    d.feed(down(0));
    expect(d.tick(2999)).toEqual([]);
    expect(d.tick(3000)).toEqual([{ kind: 'command', name: 'HELP' }]);
    expect(d.tick(3500)).toEqual([]);
    expect(d.feed(up(4000))).toEqual([]);
    expect(d.tick(9000)).toEqual([]);
  });

  it('appends no dot/dash after HELP', () => {
    const d = make();
    d.feed(down(0));
    d.tick(3000);
    d.feed(up(3500));
    const { end } = press(d, 5000, [100]);
    expect(d.tick(end + 175)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('returns [] for an orphan up', () => {
    const d = make();
    expect(d.feed(up(50))).toEqual([]);
    expect(d.tick(5000)).toEqual([]);
  });

  it('decodes ..-- as the SPACE command', () => {
    const d = make();
    const { end } = press(d, 0, [100, 100, 300, 300]);
    expect(d.tick(end + 175)).toEqual([{ kind: 'command', name: 'SPACE' }]);
  });

  it('emits unknown for a pattern in neither table', () => {
    const d = make();
    const { end } = press(d, 0, [100, 100, 100, 100, 100, 100]);
    expect(d.tick(end + 175)).toEqual([{ kind: 'unknown' }]);
  });

  it('exposes thresholds from AdaptiveTiming', () => {
    const t = make().thresholds;
    expect(t.letterGapMin).toBe(175);
    expect(t.wordGapMin).toBe(450);
    expect(t.longHoldMs).toBe(3000);
    expect(t.dotDashThreshold).toBeCloseTo(Math.sqrt(100 * 300));
  });

  it('works with buildTimeline events', () => {
    const d = make();
    const events = buildTimeline([
      { type: 'down', dt: 0, source: 'switch' },
      { type: 'up', dt: 100, source: 'switch' },
    ]);
    const out = events.flatMap((e) => d.feed(e));
    expect(out).toEqual([]);
    expect(d.tick(1000)).toEqual([{ kind: 'char', value: 'E' }, { kind: 'space' }]);
  });
});

const pulse = (t: number, channel: 0 | 1): SignalEvent => ({ type: 'pulse', t, source: 'switch', channel });
const chDown = (t: number, channel: 0 | 1): SignalEvent => ({ type: 'down', t, source: 'switch', channel });
const chUp = (t: number, channel: 0 | 1): SignalEvent => ({ type: 'up', t, source: 'switch', channel });
const makeTwo = (): MorseDecoder => new MorseDecoder({ mode: 'two-switch', initialUnitMs: 100 });

describe('MorseDecoder (two-switch)', () => {
  it('throws when dotChannel equals dashChannel', () => {
    expect(() => new MorseDecoder({ mode: 'two-switch', dotChannel: 1, dashChannel: 1 })).toThrow(
      new RangeError('dotChannel and dashChannel must differ'),
    );
  });

  it('maps a pulse on dotChannel to a dot', () => {
    const d = makeTwo();
    expect(d.feed(pulse(0, 0))).toEqual([]);
    expect(d.tick(175)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('maps a pulse on dashChannel to a dash', () => {
    const d = makeTwo();
    d.feed(pulse(0, 1));
    expect(d.tick(175)).toEqual([{ kind: 'char', value: 'T' }]);
  });

  it('maps down/up pairs by channel regardless of duration', () => {
    const d = makeTwo();
    d.feed(chDown(0, 0));
    d.feed(chUp(1000, 0));
    d.feed(pulse(1100, 1));
    expect(d.tick(1275)).toEqual([{ kind: 'char', value: 'A' }]);
  });

  it('honours custom channel mapping', () => {
    const d = new MorseDecoder({ mode: 'two-switch', dotChannel: 1, dashChannel: 0 });
    d.feed(pulse(0, 1));
    d.feed(pulse(100, 0));
    expect(d.tick(275)).toEqual([{ kind: 'char', value: 'A' }]);
  });

  it('ignores events on an unrecognised channel', () => {
    const d = new MorseDecoder({ mode: 'two-switch', dotChannel: 0, dashChannel: 1 });
    const odd = { type: 'pulse', t: 0, source: 'switch', channel: 2 } as unknown as SignalEvent;
    expect(d.feed(odd)).toEqual([]);
    expect(d.tick(10000)).toEqual([]);
  });

  it('flushes the pending letter when the next pulse arrives after the letter gap', () => {
    const d = makeTwo();
    d.feed(pulse(0, 0));
    expect(d.feed(pulse(200, 0))).toEqual([{ kind: 'char', value: 'E' }]);
    expect(d.tick(500)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('emits a space at the word gap', () => {
    const d = makeTwo();
    d.feed(pulse(0, 0));
    expect(d.feed(pulse(500, 1))).toEqual([{ kind: 'char', value: 'E' }, { kind: 'space' }]);
  });

  it('ignores a second down on the other channel while the first press is active', () => {
    const d = makeTwo();
    d.feed(chDown(0, 0));
    expect(d.feed(chDown(50, 1))).toEqual([]);
    d.feed(chUp(100, 1));
    d.feed(chUp(150, 0));
    expect(d.tick(325)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('never fires HELP from a long press in two-switch mode', () => {
    const d = makeTwo();
    d.feed(chDown(0, 1));
    expect(d.tick(10000)).toEqual([]);
  });
});

describe('MorseDecoder regression: P2 jitter envelope', () => {
  // Cause: wordGapMin = 4.5 x dotMean, but R6/P2 allow a letter gap of 3 x 1.25 = 3.75 units against
  // dots as short as 0.75 units. Once dotMean has converged to 0.75 units, wordGapMin is 3.375 units,
  // so a 3.75-unit letter gap is decoded as a word gap. This is why the existing P2 fails on some seeds.
  it('letters 0.75-unit dots apart by 3.75-unit gaps stay one word (unit 100)', () => {
    const d = new MorseDecoder({ initialUnitMs: 100 });
    const events: SignalEvent[] = [];
    let t = 0;
    for (let i = 0; i < 20; i++) {
      events.push(down(t));
      t += 75;
      events.push(up(t));
      t += 375;
    }
    // Final silence of 400 ms stays below the word gap, so no trailing space is expected.
    const tokens = decodeTimeline(d, events, 400);
    expect(tokens.filter((x) => x.kind === 'space')).toEqual([]);
  });
});



describe('MorseDecoder: exact 1:3:7 timeline (speak-fixes R1.26)', () => {
  /** Builds down/up events for a text using exact 1:3:7 timing at `unit` ms. Injected time only. */
  function exactTimeline(text: string, unit: number): SignalEvent[] {
    const events: SignalEvent[] = [];
    let t = 0;
    const words = text.split(' ');
    words.forEach((word, wi) => {
      if (wi > 0) t += 7 * unit;
      [...word].forEach((ch, ci) => {
        if (ci > 0) t += 3 * unit;
        const pattern = morsePattern(ch);
        if (pattern === undefined) throw new Error(`no Morse for ${ch}`);
        [...pattern].forEach((el, ei) => {
          if (ei > 0) t += unit;
          events.push(down(t));
          t += (el === '.' ? 1 : 3) * unit;
          events.push(up(t));
        });
      });
    });
    return events;
  }

  it.each([80, 120, 180, 250, 400])('decodes HELLO WORLD at a %i ms dot', (unit) => {
    const d = new MorseDecoder({ initialUnitMs: unit });
    const tokens = decodeTimeline(d, exactTimeline('HELLO WORLD', unit), 3 * unit);
    const text = tokens.map((x) => (x.kind === 'char' ? x.value : x.kind === 'space' ? ' ' : '?')).join('');
    expect(text).toBe('HELLO WORLD');
  });
});

describe('MorseDecoder: duplicate down and minimum press time', () => {
  it('ignores a repeated down while pressing, so a dash stays a dash (R4.2)', () => {
    const d = make();
    d.feed(down(0));
    d.feed(down(150)); // key auto-repeat
    d.feed(down(300));
    d.feed(up(400));
    expect(d.tick(400 + 30000).filter((x) => x.kind !== 'space')).toEqual([{ kind: 'char', value: 'T' }]);
  });

  it('keeps the long-hold HELP when auto-repeat downs arrive during the hold, and while HELP is held', () => {
    const d = make();
    d.feed(down(0));
    for (let t = 500; t < 3000; t += 500) d.feed(down(t));
    expect(d.tick(3000)).toEqual([{ kind: 'command', name: 'HELP' }]);
    d.feed(down(3500));
    expect(d.tick(9000)).toEqual([]);
    expect(d.feed(up(9500))).toEqual([]);
  });

  it('ignores presses shorter than max(20 ms, 0.3 x dot mean) and leaves the silence timer alone', () => {
    const d = make();
    expect(d.minPressMs).toBe(30);
    d.feed(down(0));
    d.feed(up(100)); // E pending, silence starts at 100
    d.feed(down(150));
    d.feed(up(170)); // 20 ms bounce: ignored
    expect(d.tick(100 + 175)).toEqual([{ kind: 'char', value: 'E' }]);
  });

  it('a bounce neither adds an element nor is learned', () => {
    const d = make();
    for (let i = 0; i < 20; i++) {
      d.feed(down(i * 1000));
      d.feed(up(i * 1000 + 5));
    }
    expect(d.tick(100000)).toEqual([]);
    expect(d.thresholds).toEqual(make().thresholds);
  });

  it('honours a configured minPressMs and rejects invalid values', () => {
    const d = new MorseDecoder({ initialUnitMs: 100, minPressMs: 80 });
    expect(d.minPressMs).toBe(80);
    d.feed(down(0));
    d.feed(up(70));
    expect(d.tick(30000)).toEqual([]);
    expect(() => new MorseDecoder({ minPressMs: -1 })).toThrow(RangeError);
    expect(() => new MorseDecoder({ minPressMs: Number.NaN })).toThrow(RangeError);
  });
});
