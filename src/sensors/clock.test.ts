import { describe, expect, it } from 'vitest';
import { eventMs, nowMs } from './clock';

describe('clock', () => {
  it('eventMs rounds event.timeStamp to whole milliseconds', () => {
    expect(eventMs({ timeStamp: 1234.6 } as Event)).toBe(1235);
    expect(eventMs({ timeStamp: 10.2 } as Event)).toBe(10);
  });

  it('nowMs returns a whole number close to performance.now()', () => {
    const v = nowMs();
    expect(Number.isInteger(v)).toBe(true);
    expect(Math.abs(v - performance.now())).toBeLessThan(1000);
  });
});
