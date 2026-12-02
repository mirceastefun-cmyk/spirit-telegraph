import { describe, expect, it } from "vitest";
import {
  KnockDetector,
  MINIMUM_LEVEL,
  SENSITIVITY_TABLE,
} from "./knock-detector";

/** Feeds `n` samples of `level` every 10 ms from `start`; returns the next free time. */
function settle(d: KnockDetector, level: number, n: number, start = 0): number {
  let t = start;
  for (let i = 0; i < n; i++) {
    d.feed(level, t);
    t += 10;
  }
  return t;
}

/**
 * Raises the noise floor towards `target` without ever crossing the threshold
 * (a sustained level above it counts as a knock and would freeze the floor).
 * Returns the next free time.
 */
function rampTo(d: KnockDetector, target: number): number {
  let t = 0;
  for (let i = 0; i < 600; i++) {
    d.feed(Math.min(target, d.threshold * 0.9), t);
    t += 10;
  }
  return t;
}
describe("KnockDetector", () => {
  it("emits one knock pulse with the capture time for a single loud sample (R3.1)", () => {
    const d = new KnockDetector();
    const t = settle(d, 0.01, 20);
    expect(d.feed(0.9, t)).toEqual({
      type: "pulse",
      source: "knock",
      channel: 0,
      t,
    });
    expect(d.feed(0.0, t + 10)).toBeNull();
  });

  it("yields exactly one event for a knock with ringing inside the refractory period (R3.2, R3.3)", () => {
    const d = new KnockDetector();
    const t0 = settle(d, 0.01, 20);
    const events = [
      d.feed(0.9, t0),
      d.feed(0.1, t0 + 30), // dip inside refractory
      d.feed(0.8, t0 + 60), // ringing inside refractory
      d.feed(0.1, t0 + 100),
      d.feed(0.7, t0 + 140), // still inside 150 ms
    ];
    expect(events.filter((e) => e !== null)).toHaveLength(1);
  });

  it("accepts a second knock once the refractory period has passed (R3.2)", () => {
    const d = new KnockDetector();
    const t0 = settle(d, 0.01, 20);
    expect(d.feed(0.9, t0)).not.toBeNull();
    expect(d.feed(0.0, t0 + 150)).toBeNull();
    expect(d.feed(0.9, t0 + 160)?.t).toBe(t0 + 160);
  });

  it("does not re-fire while the level stays above the threshold (rising edge only, R3.1)", () => {
    const d = new KnockDetector();
    const t0 = settle(d, 0.01, 20);
    expect(d.feed(0.9, t0)).not.toBeNull();
    expect(d.feed(0.9, t0 + 200)).toBeNull();
    expect(d.feed(0.9, t0 + 400)).toBeNull();
  });

  it("emits nothing for quiet input at or below Minimum_Level (R3.7)", () => {
    const d = new KnockDetector();
    for (let i = 0; i < 100; i++) {
      expect(d.feed(MINIMUM_LEVEL, i * 10)).toBeNull();
      expect(d.feed(MINIMUM_LEVEL / 2, i * 10 + 5)).toBeNull();
    }
  });

  it("never lets the threshold fall below Minimum_Level (R3.4)", () => {
    const d = new KnockDetector({ sensitivity: "high" });
    expect(d.threshold).toBe(MINIMUM_LEVEL);
    settle(d, 0, 50);
    expect(d.threshold).toBe(MINIMUM_LEVEL);
  });

  it("threshold is noise floor times the multiplier once above Minimum_Level (R3.4)", () => {
    const d = new KnockDetector({ sensitivity: "medium" });
    rampTo(d, 0.1);
    expect(d.threshold).toBeCloseTo(0.1 * SENSITIVITY_TABLE.medium, 3);
  });

  describe("mid-stream sensitivity change (R4.4)", () => {
    it("high sensitivity detects a level that medium would not, without losing the noise floor", () => {
      const d = new KnockDetector({ sensitivity: "medium" });
      const t = rampTo(d, 0.1);
      const medium = d.threshold;
      d.setSensitivity("high");
      expect(d.threshold).toBeCloseTo(0.1 * SENSITIVITY_TABLE.high, 3);
      expect(d.threshold).toBeLessThan(medium);
      expect(d.feed((d.threshold + medium) / 2, t)).not.toBeNull();
    });

    it("low sensitivity ignores a level that medium would detect", () => {
      const d = new KnockDetector({ sensitivity: "medium" });
      const t = rampTo(d, 0.1);
      const level = d.threshold * 1.1;
      d.setSensitivity("low");
      expect(d.threshold).toBeGreaterThan(level);
      expect(d.feed(level, t)).toBeNull();
    });
  });

  it("holds the noise floor while a knock is in progress (R3.5, R3.6)", () => {
    const d = new KnockDetector();
    const t0 = rampTo(d, 0.1);
    const before = d.threshold;
    expect(d.feed(0.9, t0)).not.toBeNull();
    for (let i = 1; i <= 30; i++) d.feed(0.9, t0 + i * 10);
    expect(d.threshold).toBe(before);
  });

  it("resumes adapting the noise floor after the knock ends (R3.5)", () => {
    const d = new KnockDetector();
    const t0 = rampTo(d, 0.1);
    const before = d.threshold;
    d.feed(0.9, t0);
    d.feed(0.1, t0 + 200); // below threshold: knock over, floor adapts again
    settle(d, 0.2, 50, t0 + 210);
    expect(d.threshold).toBeGreaterThan(before);
  });
});
