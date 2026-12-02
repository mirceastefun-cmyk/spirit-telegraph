import { describe, expect, it, vi } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import { Scanner } from './scanner';

const down = (t: number): SignalEvent => ({ type: 'down', t, source: 'switch', channel: 0 });
const up = (t: number): SignalEvent => ({ type: 'up', t, source: 'switch', channel: 0 });

describe('Scanner', () => {
  it('starts on the first item and steps every interval, wrapping after the last', () => {
    const s = new Scanner({ count: 3, intervalMs: 1000 });
    s.tick(0);
    expect(s.getIndex()).toBe(0);
    s.tick(999);
    expect(s.getIndex()).toBe(0);
    s.tick(1000);
    expect(s.getIndex()).toBe(1);
    s.tick(2000);
    s.tick(3000);
    expect(s.getIndex()).toBe(0);
  });

  it('a down event selects the highlighted item and restarts from the first item', () => {
    const s = new Scanner({ count: 3, intervalMs: 1000 });
    const selected = vi.fn();
    s.onSelect(selected);
    s.tick(0);
    s.tick(1000);
    s.feed(down(1100));
    expect(selected).toHaveBeenCalledWith(1);
    expect(s.getIndex()).toBe(0);
    s.tick(1200);
    s.tick(2100);
    expect(s.getIndex()).toBe(0);
    s.tick(2200);
    expect(s.getIndex()).toBe(1);
  });

  it('ignores up events', () => {
    const s = new Scanner({ count: 2, intervalMs: 1000 });
    const selected = vi.fn();
    s.onSelect(selected);
    s.feed(up(0));
    expect(selected).not.toHaveBeenCalled();
  });

  it('a knock pulse selects the highlighted item and restarts the scan', () => {
    const s = new Scanner({ count: 3, intervalMs: 1000 });
    const selected = vi.fn();
    s.onSelect(selected);
    s.tick(0);
    s.tick(1000);
    s.feed({ type: 'pulse', t: 1100, source: 'knock', channel: 0 });
    expect(selected).toHaveBeenCalledWith(1);
    expect(s.getIndex()).toBe(0);
  });

  it('pause stops the highlight and resume restarts the interval', () => {
    const s = new Scanner({ count: 3, intervalMs: 1000 });
    s.tick(0);
    s.pause();
    s.tick(5000);
    expect(s.getIndex()).toBe(0);
    expect(s.isPaused()).toBe(true);
    s.resume();
    s.tick(6000);
    s.tick(6999);
    expect(s.getIndex()).toBe(0);
    s.tick(7000);
    expect(s.getIndex()).toBe(1);
  });

  it('does not move or select while blocked', () => {
    const s = new Scanner({ count: 3, intervalMs: 1000 });
    const selected = vi.fn();
    s.onSelect(selected);
    s.tick(0);
    s.setBlocked(true);
    s.tick(5000);
    s.feed(down(5000));
    expect(s.getIndex()).toBe(0);
    expect(selected).not.toHaveBeenCalled();
    s.setBlocked(false);
    s.tick(6000);
    s.tick(7000);
    expect(s.getIndex()).toBe(1);
  });

  it('uses a changed interval and ignores invalid ones', () => {
    const s = new Scanner({ count: 3, intervalMs: 1000 });
    s.setIntervalMs(500);
    s.setIntervalMs(0);
    s.setIntervalMs(Number.NaN);
    s.tick(0);
    s.tick(500);
    expect(s.getIndex()).toBe(1);
  });

  it('notifies subscribers and handles an empty list', () => {
    const s = new Scanner({ count: 0, intervalMs: 1000 });
    const changed = vi.fn();
    s.subscribe(changed);
    s.tick(0);
    s.tick(5000);
    s.feed(down(5000));
    expect(s.getIndex()).toBe(0);
    s.setCount(2);
    s.tick(6000);
    s.tick(7000);
    expect(s.getIndex()).toBe(1);
    expect(changed).toHaveBeenCalled();
  });

  it('reset returns to the first item and clears pause', () => {
    const s = new Scanner({ count: 3, intervalMs: 1000 });
    s.tick(0);
    s.tick(1000);
    s.pause();
    s.reset();
    expect(s.getIndex()).toBe(0);
    expect(s.isPaused()).toBe(false);
  });
});
