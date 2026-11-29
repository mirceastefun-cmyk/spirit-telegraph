import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SignalEvent, SignalSource } from '../signal/signal-event';
import { YesNoDecoder } from './yesno-decoder';

const ev = (
  type: SignalEvent['type'],
  t: number,
  source: SignalSource = 'knock',
): SignalEvent => ({ type, t, source, channel: 0 });

describe('YesNoDecoder', () => {
  it('single down then settle → yes', () => {
    const d = new YesNoDecoder({ settleMs: 1000 });
    d.feed(ev('down', 0));
    expect(d.tick(999)).toBeNull();
    expect(d.tick(1000)).toEqual({ kind: 'answer', value: 'yes' });
  });

  it('two downs then settle → no', () => {
    const d = new YesNoDecoder({ settleMs: 1000 });
    d.feed(ev('down', 0));
    d.feed(ev('pulse', 400));
    expect(d.tick(1399)).toBeNull();
    expect(d.tick(1400)).toEqual({ kind: 'answer', value: 'no' });
  });

  it('zero signals → null', () => {
    expect(new YesNoDecoder().tick(100000)).toBeNull();
  });

  it('three signals → null', () => {
    const d = new YesNoDecoder({ settleMs: 500 });
    d.feed(ev('down', 0));
    d.feed(ev('down', 100));
    d.feed(ev('down', 200));
    expect(d.tick(10000)).toBeNull();
  });

  it('ignores events from a non-matching source', () => {
    const d = new YesNoDecoder({ settleMs: 500, source: 'knock' });
    d.feed(ev('down', 0, 'switch'));
    expect(d.tick(5000)).toBeNull();
    d.feed(ev('pulse', 6000, 'knock'));
    d.feed(ev('down', 6100, 'blink'));
    expect(d.tick(6600)).toEqual({ kind: 'answer', value: 'yes' });
  });

  it('returns null after settling until a new signal arrives', () => {
    const d = new YesNoDecoder({ settleMs: 500 });
    d.feed(ev('down', 0));
    expect(d.tick(500)).not.toBeNull();
    expect(d.tick(501)).toBeNull();
    expect(d.tick(9000)).toBeNull();
    d.feed(ev('down', 10000));
    expect(d.tick(10500)).toEqual({ kind: 'answer', value: 'yes' });
  });

  it('throws RangeError for out-of-range settleMs', () => {
    expect(() => new YesNoDecoder({ settleMs: 499 })).toThrow(RangeError);
    expect(() => new YesNoDecoder({ settleMs: 10001 })).toThrow(
      'settleMs must be in [500, 10000]',
    );
    expect(() => new YesNoDecoder({ settleMs: Number.NaN })).toThrow(RangeError);
    expect(() => new YesNoDecoder({ settleMs: 500 })).not.toThrow();
    expect(() => new YesNoDecoder({ settleMs: 10000 })).not.toThrow();
  });

  it('does not count up events', () => {
    const d = new YesNoDecoder({ settleMs: 500 });
    d.feed(ev('down', 0));
    d.feed(ev('up', 100));
    expect(d.tick(600)).toEqual({ kind: 'answer', value: 'yes' });
  });
});

describe('YesNoDecoder properties', () => {
  // Feature: signal-core, Property 7: Yes/No single answer per window
  /** **Validates: Requirements 9.5, 11.7** */
  it('emits at most one answer per settle window, matching the signal count', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 500, max: 5000 }),
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 1, max: 499 }),
        (settleMs, count, spacing) => {
          const d = new YesNoDecoder({ settleMs, source: 'switch' });
          for (let i = 0; i < count; i++) {
            expect(d.feed(ev('down', i * spacing, 'switch'))).toBeNull();
          }
          const nowMs = count * spacing + settleMs;
          const first = d.tick(nowMs);
          if (count === 1) expect(first).toEqual({ kind: 'answer', value: 'yes' });
          else if (count === 2) expect(first).toEqual({ kind: 'answer', value: 'no' });
          else expect(first).toBeNull();
          expect(d.tick(nowMs)).toBeNull();
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('YesNoDecoder: unticked window', () => {
  it('resolves the old window and returns its answer when a signal arrives settleMs or more later', () => {
    const d = new YesNoDecoder({ settleMs: 1500 });
    expect(d.feed(ev('down', 0))).toBeNull();
    expect(d.feed(ev('down', 1499))).toBeNull(); // same window
    expect(d.feed(ev('down', 1499 + 1500))).toEqual({ kind: 'answer', value: 'no' });
    expect(d.tick(1499 + 1500 + 1500)).toEqual({ kind: 'answer', value: 'yes' });
  });
});
