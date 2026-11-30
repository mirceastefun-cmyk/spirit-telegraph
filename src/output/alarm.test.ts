import { describe, expect, it } from 'vitest';
import { BELL_INTERVAL_MS, createAlarm } from './alarm';
import { FakeAudioContext, FakeScheduler } from './fake-audio';

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('alarm', () => {
  it('rings immediately and repeats at most every 3 s', async () => {
    const ctx = new FakeAudioContext();
    const sched = new FakeScheduler();
    const a = createAlarm(() => ctx, sched);
    a.start(0.8);
    await flush();
    const first = ctx.oscillators.length;
    expect(first).toBeGreaterThan(0);
    expect(BELL_INTERVAL_MS).toBeLessThanOrEqual(3000);
    expect([...sched.timers.values()][0]?.ms).toBe(BELL_INTERVAL_MS);
    sched.fire();
    await flush();
    expect(ctx.oscillators.length).toBe(first * 2);
  });

  it('scales the bell level with the volume setting', async () => {
    const quiet = new FakeAudioContext();
    const loud = new FakeAudioContext();
    createAlarm(() => quiet, new FakeScheduler()).start(0.2);
    createAlarm(() => loud, new FakeScheduler()).start(1);
    await flush();
    expect(quiet.gains[0]?.peak ?? 0).toBeLessThan(loud.gains[0]?.peak ?? 0);
  });

  it('catches blocked audio and retries on the next user input', async () => {
    const ctx = new FakeAudioContext();
    ctx.state = 'suspended';
    ctx.blocked = true;
    const a = createAlarm(() => ctx, new FakeScheduler());
    a.start(1);
    await flush();
    expect(a.isActive).toBe(true);
    expect(a.isBlocked).toBe(true);
    expect(ctx.oscillators).toHaveLength(0);

    ctx.blocked = false;
    a.retryIfBlocked();
    await flush();
    expect(a.isBlocked).toBe(false);
    expect(ctx.oscillators.length).toBeGreaterThan(0);
  });

  it('retryIfBlocked does nothing when audio is not blocked', async () => {
    const ctx = new FakeAudioContext();
    const a = createAlarm(() => ctx, new FakeScheduler());
    a.start(1);
    await flush();
    const n = ctx.oscillators.length;
    a.retryIfBlocked();
    await flush();
    expect(ctx.oscillators.length).toBe(n);
  });

  it('treats a missing AudioContext as blocked without throwing', async () => {
    const a = createAlarm(() => {
      throw new Error('no audio');
    }, new FakeScheduler());
    a.start(1);
    await flush();
    expect(a.isBlocked).toBe(true);
  });

  it('stop clears the repeat and ignores later input', async () => {
    const ctx = new FakeAudioContext();
    const sched = new FakeScheduler();
    const a = createAlarm(() => ctx, sched);
    a.start(1);
    await flush();
    a.stop();
    const n = ctx.oscillators.length;
    expect(sched.timers.size).toBe(0);
    expect(a.isActive).toBe(false);
    a.retryIfBlocked();
    sched.fire();
    await flush();
    expect(ctx.oscillators.length).toBe(n);
  });
});
