import { describe, expect, it } from 'vitest';
import { LongHoldDetector, effectiveHoldThreshold } from './long-hold-detector';
import type { SignalEvent } from '../signal/signal-event';

const down = (t: number): SignalEvent => ({ type: 'down', t, source: 'switch', channel: 0 });
const up = (t: number): SignalEvent => ({ type: 'up', t, source: 'switch', channel: 0 });

describe('LongHoldDetector', () => {
  it('rejects non-positive or non-finite thresholds', () => {
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(() => new LongHoldDetector({ longHoldMs: bad })).toThrow(RangeError);
    }
    expect(() => new LongHoldDetector({ longHoldMs: 1000 }).setLongHoldMs(0)).toThrow(RangeError);
  });

  it('fires exactly at the boundary, not one ms before', () => {
    const d = new LongHoldDetector({ longHoldMs: 3000 });
    d.feed(down(100));
    expect(d.tick(3099)).toBe(false);
    expect(d.tick(3100)).toBe(true);
  });

  it('fires only once per press', () => {
    const d = new LongHoldDetector({ longHoldMs: 1500 });
    d.feed(down(0));
    expect(d.tick(2000)).toBe(true);
    expect(d.tick(2001)).toBe(false);
    expect(d.tick(9000)).toBe(false);
  });

  it('fires again on a new press', () => {
    const d = new LongHoldDetector({ longHoldMs: 1500 });
    d.feed(down(0));
    expect(d.tick(1500)).toBe(true);
    d.feed(up(1600));
    d.feed(down(2000));
    expect(d.tick(3499)).toBe(false);
    expect(d.tick(3500)).toBe(true);
  });

  it('up cancels the press', () => {
    const d = new LongHoldDetector({ longHoldMs: 1500 });
    d.feed(down(0));
    d.feed(up(1000));
    expect(d.tick(5000)).toBe(false);
  });

  it('never fires without a press', () => {
    expect(new LongHoldDetector({ longHoldMs: 1500 }).tick(100000)).toBe(false);
  });

  it('applies setLongHoldMs mid-press', () => {
    const d = new LongHoldDetector({ longHoldMs: 3000 });
    d.feed(down(0));
    expect(d.tick(2000)).toBe(false);
    d.setLongHoldMs(1500);
    expect(d.tick(2000)).toBe(true);

    const e = new LongHoldDetector({ longHoldMs: 1500 });
    e.feed(down(0));
    e.setLongHoldMs(4000);
    expect(e.tick(3999)).toBe(false);
    expect(e.tick(4000)).toBe(true);
  });

  it('ignores a repeated down while held', () => {
    const d = new LongHoldDetector({ longHoldMs: 1500 });
    d.feed(down(0));
    d.feed(down(1000));
    expect(d.tick(1500)).toBe(true);
  });
});

describe('effectiveHoldThreshold', () => {
  it('uses the larger value on spell', () => {
    expect(effectiveHoldThreshold('spell', 3000, 4500)).toBe(4500);
    expect(effectiveHoldThreshold('spell', 5000, 3000)).toBe(5000);
  });

  it('uses the setting on yesno and phrases', () => {
    expect(effectiveHoldThreshold('yesno', 1500, 9000)).toBe(1500);
    expect(effectiveHoldThreshold('phrases', 2500, 9000)).toBe(2500);
  });
});
