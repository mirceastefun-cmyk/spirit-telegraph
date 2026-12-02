import { describe, expect, it } from 'vitest';
import { calibrationResult, SPEED_RANGE } from './calibration';

/** Validates: Requirements 1.18, 1.25 */
describe('calibrationResult', () => {
  it('returns the value when five durations are equal', () => {
    expect(calibrationResult([200, 200, 200, 200, 200])).toBe(200);
  });

  it('uses the median of unsorted input', () => {
    expect(calibrationResult([500, 100, 300, 400, 200])).toBe(300);
  });

  it('does not mutate the input array', () => {
    const input = [500, 100, 300, 400, 200];
    calibrationResult(input);
    expect(input).toEqual([500, 100, 300, 400, 200]);
  });

  it('averages the two middle values for even length', () => {
    expect(calibrationResult([100, 400, 200, 300])).toBe(250);
  });

  it('clamps low medians to 60', () => {
    expect(SPEED_RANGE.min).toBe(60);
    expect(calibrationResult([1, 5, 10, 20, 30])).toBe(60);
  });

  it('clamps high medians to 600', () => {
    expect(SPEED_RANGE.max).toBe(600);
    expect(calibrationResult([700, 800, 900, 1000, 5000])).toBe(600);
  });

  it('rounds .5 up to the next whole millisecond', () => {
    expect(calibrationResult([100, 101])).toBe(101); // median 100.5
    expect(calibrationResult([200.5, 200.5, 200.5, 200.5, 200.5])).toBe(201);
  });
});
