// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { KnockStatus, MicErrorReason } from './microphone';
import { createSoundActivity } from '@/output/sound-activity';
import { createKnockSensor, mapMicError } from './knock';
import { createFakeMicrophone } from './test-fakes/microphone';
import { installKnockTestHookIfEnabled } from './test-fakes/knock-test-hook';

function makeTarget() {
  const listeners = new Map<string, Set<() => void>>();
  return {
    addEventListener: vi.fn((type: string, cb: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: () => void) => {
      listeners.get(type)?.delete(cb);
    }),
    count: (type: string) => listeners.get(type)?.size ?? 0,
    fire: (type: string) => {
      for (const cb of [...(listeners.get(type) ?? [])]) cb();
    },
  };
}

function setup(state: 'running' | 'suspended' = 'running') {
  const adapter = createFakeMicrophone(state);
  const target = makeTarget();
  const statuses: Array<[KnockStatus, MicErrorReason | undefined]> = [];
  const events: SignalEvent[] = [];
  const onNeedsGesture = vi.fn();
  const onCount = vi.fn();
  const onLevel = vi.fn();
  const sensor = createKnockSensor({
    adapter,
    getSensitivity: () => 'medium',
    onEvent: (e) => events.push(e),
    onStatus: (s, r) => statuses.push([s, r]),
    onNeedsGesture,
    onCount,
    onLevel,
    gestureTarget: target as unknown as Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
  });
  return { adapter, target, statuses, events, onNeedsGesture, onCount, onLevel, sensor };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.__spiritTelegraphKnockTestHook;
});

describe('mapMicError', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'not-found'],
    ['OverconstrainedError', 'not-found'],
    ['NotSupportedError', 'unsupported'],
    ['SomethingElse', 'unsupported'],
  ])('maps %s to %s', (name, reason) => {
    expect(mapMicError({ name })).toBe(reason);
  });

  it('maps non-objects to unsupported', () => {
    expect(mapMicError(null)).toBe('unsupported');
    expect(mapMicError('x')).toBe('unsupported');
  });
});

describe('createKnockSensor status transitions', () => {
  it('goes off -> starting -> listening with a running context', async () => {
    const { sensor, statuses, adapter, onNeedsGesture } = setup();
    expect(sensor.status).toBe('off');
    await sensor.start();
    expect(statuses.map(([s]) => s)).toEqual(['starting', 'listening']);
    expect(sensor.status).toBe('listening');
    expect(adapter.started).toBe(true);
    expect(onNeedsGesture).not.toHaveBeenCalled();
  });

  it('start() is a no-op while listening', async () => {
    const { sensor, adapter } = setup();
    await sensor.start();
    await sensor.start();
    expect(adapter.startCount).toBe(1);
  });

  it('stop() stops the adapter and returns to off', async () => {
    const { sensor, adapter, statuses } = setup();
    await sensor.start();
    sensor.stop();
    expect(adapter.started).toBe(false);
    expect(adapter.stopCount).toBeGreaterThan(0);
    expect(statuses[statuses.length - 1]).toEqual(['off', undefined]);
    expect(sensor.status).toBe('off');
  });

  it('emits knock pulses and counts them; count resets on start', async () => {
    const { sensor, adapter, events, onCount } = setup();
    await sensor.start();
    adapter.emitLevel(0.5, 100);
    adapter.emitLevel(0, 300);
    adapter.emitLevel(0.5, 500);
    expect(events.map((e) => e.t)).toEqual([100, 500]);
    expect(events.every((e) => e.type === 'pulse' && e.source === 'knock')).toBe(true);
    expect(sensor.knockCount).toBe(2);
    expect(onCount).toHaveBeenLastCalledWith(2);
    sensor.stop();
    await sensor.start();
    expect(sensor.knockCount).toBe(0);
  });

  it('reports level and threshold to onLevel', async () => {
    const { sensor, adapter, onLevel } = setup();
    await sensor.start();
    adapter.emitLevel(0.01, 10);
    expect(onLevel).toHaveBeenCalledWith(0.01, expect.any(Number));
  });

  it('ignores injected levels unless listening', () => {
    const { sensor, events } = setup();
    sensor.injectLevel(1, 0);
    expect(events).toEqual([]);
  });

  it('injectLevel feeds the detector while listening', async () => {
    const { sensor, events } = setup();
    await sensor.start();
    sensor.injectLevel(1, 50);
    expect(events).toHaveLength(1);
  });
});

describe('createKnockSensor errors', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'not-found'],
    ['NotSupportedError', 'unsupported'],
  ] as const)('%s gives error reason %s and stops the adapter', async (name, reason) => {
    const { sensor, adapter, statuses } = setup();
    adapter.failNextStart({ name });
    await sensor.start();
    expect(sensor.status).toBe('error');
    expect(statuses[statuses.length - 1]).toEqual(['error', reason]);
    expect(adapter.stopCount).toBeGreaterThan(0);
  });

  it('does not retry on its own; only an explicit start() retries', async () => {
    const { sensor, adapter } = setup();
    adapter.failNextStart({ name: 'NotAllowedError' });
    await sensor.start();
    await flush();
    expect(adapter.startCount).toBe(1);
    await sensor.start();
    expect(adapter.startCount).toBe(2);
    expect(sensor.status).toBe('listening');
  });

  it('reports "ended" when the stream ends while listening', async () => {
    const { sensor, adapter, statuses } = setup();
    await sensor.start();
    adapter.end();
    expect(sensor.status).toBe('error');
    expect(statuses[statuses.length - 1]).toEqual(['error', 'ended']);
    await flush();
    expect(adapter.startCount).toBe(1);
  });
});

describe('createKnockSensor autoplay gesture', () => {
  it('stays in starting and asks for a gesture when the context is suspended', async () => {
    const { sensor, onNeedsGesture, target } = setup('suspended');
    await sensor.start();
    expect(sensor.status).toBe('starting');
    expect(onNeedsGesture).toHaveBeenCalledWith(true);
    expect(target.count('keydown')).toBe(1);
    expect(target.count('pointerdown')).toBe(1);
  });

  it.each(['keydown', 'pointerdown'])('%s resumes, listens and clears the message', async (type) => {
    const { sensor, adapter, onNeedsGesture, target } = setup('suspended');
    await sensor.start();
    adapter.allowResume();
    target.fire(type);
    await flush();
    expect(sensor.status).toBe('listening');
    expect(onNeedsGesture).toHaveBeenLastCalledWith(false);
    expect(target.count('keydown')).toBe(0);
    expect(target.count('pointerdown')).toBe(0);
  });

  it('keeps the listeners when a gesture arrives before resume is allowed', async () => {
    const { sensor, target, onNeedsGesture } = setup('suspended');
    await sensor.start();
    target.fire('keydown');
    await flush();
    expect(sensor.status).toBe('starting');
    expect(target.count('keydown')).toBe(1);
    expect(target.count('pointerdown')).toBe(1);
    expect(onNeedsGesture).not.toHaveBeenCalledWith(false);
  });

  it('stop() while waiting removes both listeners and clears the message', async () => {
    const { sensor, target, onNeedsGesture } = setup('suspended');
    await sensor.start();
    sensor.stop();
    expect(target.count('keydown')).toBe(0);
    expect(target.count('pointerdown')).toBe(0);
    expect(onNeedsGesture).toHaveBeenLastCalledWith(false);
    expect(sensor.status).toBe('off');
  });

  it('a late resume after stop() does not revive the sensor', async () => {
    const { sensor, adapter, target } = setup('suspended');
    await sensor.start();
    adapter.allowResume();
    target.fire('keydown');
    sensor.stop();
    await flush();
    expect(sensor.status).toBe('off');
  });
});

describe('knock test hook', () => {
  it('is absent when VITE_KNOCK_TEST_HOOK is unset', async () => {
    vi.stubEnv('VITE_KNOCK_TEST_HOOK', '');
    const { sensor } = setup();
    installKnockTestHookIfEnabled(sensor);
    expect(window.__spiritTelegraphKnockTestHook).toBeUndefined();
  });

  it("is present when VITE_KNOCK_TEST_HOOK is '1' and feeds the sensor", async () => {
    vi.stubEnv('VITE_KNOCK_TEST_HOOK', '1');
    const { sensor, events } = setup();
    await sensor.start();
    installKnockTestHookIfEnabled(sensor);
    const hook = window.__spiritTelegraphKnockTestHook;
    expect(hook).toBeDefined();
    hook?.injectKnock(1000);
    expect(events.map((e) => e.t)).toEqual([1000]);
  });
});

describe('Sound_Guard', () => {
  async function guarded() {
    const activity = createSoundActivity();
    const adapter = createFakeMicrophone('running');
    const events: SignalEvent[] = [];
    const onLevel = vi.fn();
    const sensor = createKnockSensor({
      adapter,
      getSensitivity: () => 'medium',
      isGuarded: (t) => activity.isGuarded(t),
      onEvent: (e) => events.push(e),
      onStatus: () => undefined,
      onLevel,
    });
    await sensor.start();
    return { activity, events, onLevel, sensor };
  }

  it('discards levels while sound plays and keeps the meter updating', async () => {
    const { activity, events, onLevel, sensor } = await guarded();
    activity.markStart();
    sensor.injectLevel(1, 100);
    expect(events).toHaveLength(0);
    expect(sensor.knockCount).toBe(0);
    expect(onLevel).toHaveBeenCalledWith(1, expect.any(Number));
  });

  it('discards levels until 300 ms after the sound ends, accepts at exactly 300 ms', async () => {
    const { activity, events, sensor } = await guarded();
    activity.markStart();
    activity.markEnd(1000);
    sensor.injectLevel(0, 900);
    sensor.injectLevel(1, 1299);
    expect(events).toHaveLength(0);
    sensor.injectLevel(0, 1300);
    sensor.injectLevel(1, 1400);
    expect(events).toHaveLength(1);
    expect(events[0]?.t).toBe(1400);
  });

  it('does not count a sound still loud when the guard ends as a knock', async () => {
    const { activity, events, sensor } = await guarded();
    activity.markBurst(1000, 0);
    sensor.injectLevel(1, 1100);
    sensor.injectLevel(1, 1300);
    sensor.injectLevel(1, 1400);
    expect(events).toHaveLength(0);
    sensor.injectLevel(0, 1500);
    sensor.injectLevel(1, 1700);
    expect(events).toHaveLength(1);
  });

  it('knocks normally when no sound has played', async () => {
    const { events, sensor } = await guarded();
    sensor.injectLevel(1, 10);
    expect(events).toHaveLength(1);
  });
});
