/** Allowed typing-speed range in milliseconds. Implements speak-fixes R1.18, R1.25 */
export const SPEED_RANGE = { min: 60, max: 600 } as const;

/**
 * Computes the calibrated typing speed from press durations: the median
 * (average of the two middle values for even length), clamped to
 * SPEED_RANGE and rounded to a whole millisecond.
 *
 * Implements speak-fixes R1.18, R1.25
 */
export function calibrationResult(durationsMs: readonly number[]): number {
  const sorted = [...durationsMs].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return SPEED_RANGE.min;
  const mid = Math.floor(n / 2);
  const median =
    n % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  const clamped = Math.min(SPEED_RANGE.max, Math.max(SPEED_RANGE.min, median));
  return Math.round(clamped);
}
