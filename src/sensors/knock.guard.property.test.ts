import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { SignalEvent } from '@/core/signal/signal-event';
import { createKnockSensor } from './knock';
import { createFakeMicrophone } from './test-fakes/microphone';

const GUARD_TAIL_MS = 300;
const RUNS = 150;

interface SoundWindow {
  readonly start: number;
  readonly stop: number;
}

/** Guard window of one sound: from its start to 300 ms after its stop. */
const inWindow = (w: SoundWindow, t: number): boolean => t >= w.start && t < w.stop + GUARD_TAIL_MS;

async function run(
  windows: readonly SoundWindow[],
  samples: readonly (readonly [number, number])[],
): Promise<SignalEvent[]> {
  const mic = createFakeMicrophone('running');
  const events: SignalEvent[] = [];
  const sensor = createKnockSensor({
    adapter: mic,
    getSensitivity: () => 'medium',
    isGuarded: (t) => windows.some((w) => inWindow(w, t)),
    onEvent: (e) => events.push(e),
    onStatus: () => undefined,
    gestureTarget: { addEventListener: () => undefined, removeEventListener: () => undefined },
  });
  await sensor.start();
  for (const [level, t] of samples) mic.emitLevel(level, t);
  sensor.stop();
  return events;
}

describe('Sound_Guard (property)', () => {
  /**
   * Property 7: discards every Level inside its window.
   * **Validates: Requirements 8.1, 8.2**
   */
  it('emits no knock whose time lies inside a guard window', async () => {
    const arb = fc.record({
      windows: fc.array(
        fc.record({
          start: fc.integer({ min: 0, max: 5000 }),
          stop: fc.integer({ min: 0, max: 5000 }),
        }),
        { maxLength: 4 },
      ),
      steps: fc.array(
        fc.record({ dt: fc.integer({ min: 1, max: 120 }), level: fc.double({ min: 0, max: 1, noNaN: true }) }),
        { minLength: 1, maxLength: 150 },
      ),
    });
    await fc.assert(
      fc.asyncProperty(arb, async ({ windows, steps }) => {
        const ws = windows.map((w) => ({ start: w.start, stop: w.start + w.stop }));
        let t = 0;
        const samples = steps.map((s): [number, number] => {
          t += s.dt;
          return [s.level, t];
        });
        const events = await run(ws, samples);
        for (const e of events) expect(ws.some((w) => inWindow(w, e.t))).toBe(false);
      }),
      { numRuns: RUNS },
    );
  });

  /**
   * Property 7: a fresh rising edge is demanded after the window.
   * **Validates: Requirements 8.3**
   */
  it('does not knock on a level that stays high across the guard end, only after a drop', async () => {
    const arb = fc.record({
      start: fc.integer({ min: 100, max: 2000 }),
      length: fc.integer({ min: 0, max: 1500 }),
      high: fc.double({ min: 0.1, max: 1, noNaN: true }),
      step: fc.integer({ min: 5, max: 60 }),
    });
    await fc.assert(
      fc.asyncProperty(arb, async ({ start, length, high, step }) => {
        const w: SoundWindow = { start, stop: start + length };
        const end = w.stop + GUARD_TAIL_MS;
        const samples: [number, number][] = [];
        for (let t = 0; t < end + 600; t += step) samples.push([high, t]);
        const held = await run([w], samples);
        for (const e of held) expect(e.t).toBeLessThan(w.start);

        // Dropping to silence then rising again after the window does knock.
        const drop: [number, number][] = [...samples, [0, end + 700], [high, end + 900]];
        const after = await run([w], drop);
        expect(after.some((e) => e.t === end + 900)).toBe(true);
        expect(after.filter((e) => e.t >= end && e.t < end + 900)).toHaveLength(0);
      }),
      { numRuns: RUNS },
    );
  });
});
