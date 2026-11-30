import { describe, expect, it } from 'vitest';
import { ALARM_PATTERN, createVibration } from './vibration';
import { FakeScheduler } from './fake-audio';

function fakeNav() {
  const calls: Array<number | number[]> = [];
  return {
    calls,
    nav: {
      vibrate: (p: number | number[]) => {
        calls.push(p);
        return true;
      },
    },
  };
}

describe('vibration', () => {
  it('pulses for 30 ms', () => {
    const { nav, calls } = fakeNav();
    createVibration(nav, new FakeScheduler()).pulse();
    expect(calls).toEqual([30]);
  });

  it('repeats the alarm pattern and stops with vibrate(0)', () => {
    const { nav, calls } = fakeNav();
    const sched = new FakeScheduler();
    const v = createVibration(nav, sched);
    v.startAlarm();
    v.startAlarm();
    expect(sched.timers.size).toBe(1);
    sched.fire();
    expect(calls).toEqual([[...ALARM_PATTERN], [...ALARM_PATTERN]]);
    v.stopAlarm();
    expect(sched.timers.size).toBe(0);
    expect(calls.at(-1)).toBe(0);
  });

  it('skips everything where vibrate is absent', () => {
    const sched = new FakeScheduler();
    const v = createVibration({}, sched);
    expect(v.isSupported).toBe(false);
    expect(() => {
      v.pulse();
      v.startAlarm();
      v.stopAlarm();
    }).not.toThrow();
    expect(sched.timers.size).toBe(0);
  });
});
