import { describe, expect, it } from 'vitest';
import { HelpKnockDetector } from './help-knock-detector';

/** Feeds knocks at `t0 + i * gap` and returns the result of each feed. */
function run(d: HelpKnockDetector, n: number, gap: number, t0 = 0): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < n; i++) out.push(d.feed(t0 + i * gap));
  return out;
}

describe('HelpKnockDetector', () => {
  it('fires on the 8th knock when every gap is 599 ms', () => {
    const results = run(new HelpKnockDetector(), 8, 599);
    expect(results.slice(0, 7).every((r) => !r)).toBe(true);
    expect(results[7]).toBe(true);
  });

  it('restarts the run when a gap is exactly 600 ms', () => {
    const d = new HelpKnockDetector();
    run(d, 7, 100); // knocks at 0..600
    expect(d.feed(600 + 600)).toBe(false); // restarts at 1
    // 7 more quick knocks after the restart reach 8 total in the new run
    const rest = run(d, 7, 100, 1300);
    expect(rest.slice(0, 6).every((r) => !r)).toBe(true);
    expect(rest[6]).toBe(true);
  });

  it('does not count knocks from before a 600 ms gap', () => {
    const d = new HelpKnockDetector();
    run(d, 7, 100);
    const results = run(d, 7, 100, 600 + 600);
    expect(results.every((r) => !r)).toBe(true);
  });

  it('never fires for 7 knocks', () => {
    expect(run(new HelpKnockDetector(), 7, 50).some((r) => r)).toBe(false);
  });

  it('never fires for 1 or 2 knocks', () => {
    expect(run(new HelpKnockDetector(), 1, 100)).toEqual([false]);
    expect(run(new HelpKnockDetector(), 2, 100)).toEqual([false, false]);
  });
});
