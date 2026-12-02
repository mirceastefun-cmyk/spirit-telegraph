import type { SignalEvent } from '../signal/signal-event';

/** Microphone sensitivity setting. Implements knock-input R4.1 */
export type Sensitivity = 'low' | 'medium' | 'high';

/**
 * Maps each Sensitivity to its Noise_Floor multiplier. The only place the
 * multipliers are defined.
 * Implements knock-input R3.4, R4.3
 */
export const SENSITIVITY_TABLE: Record<Sensitivity, number> = {
  low: 6,
  medium: 4,
  high: 2.5,
};

/** Absolute Level below which no knock is detected. Implements knock-input R3.4, R3.7 */
export const MINIMUM_LEVEL = 0.02;

/** Refractory_Period in ms after a detected knock. Implements knock-input R3.2, R3.3 */
const REFRACTORY_MS = 150;

/** Smoothing factor of the Noise_Floor moving average. Implements knock-input R3.5 */
const NOISE_FLOOR_ALPHA = 0.1;

/** Implements knock-input R4.2 */
export interface KnockDetectorConfig {
  /** Defaults to 'medium'. */
  readonly sensitivity?: Sensitivity;
}

/**
 * Pure onset detector for microphone Levels. Deterministic: no timers,
 * no Date.now(), no randomness. Time is the `t` passed to `feed`.
 * Implements knock-input R3.1–R3.8
 */
export class KnockDetector {
  private sensitivity: Sensitivity;
  private noiseFloor = 0;
  private refractoryUntil: number | null = null;
  private aboveThreshold = false;

  constructor(config: KnockDetectorConfig = {}) {
    this.sensitivity = config.sensitivity ?? 'medium';
  }

  /**
   * Applies a new multiplier from the next sample on, keeping all other state.
   * Implements knock-input R4.4
   */
  setSensitivity(s: Sensitivity): void {
    this.sensitivity = s;
  }

  /**
   * Current Onset_Threshold: max(Minimum_Level, Noise_Floor × multiplier).
   * Implements knock-input R3.4
   */
  get threshold(): number {
    return Math.max(MINIMUM_LEVEL, this.noiseFloor * SENSITIVITY_TABLE[this.sensitivity]);
  }

  /**
   * Feeds one Level sample (0..1) captured at `t` ms. Returns a knock pulse
   * when a rising edge crosses the threshold outside the refractory period,
   * otherwise null. The Noise_Floor adapts only while no knock is in progress.
   * Implements knock-input R3.1, R3.2, R3.3, R3.5, R3.6, R3.7, R3.8
   */
  feed(level: number, t: number): SignalEvent | null {
    if (this.refractoryUntil !== null && t < this.refractoryUntil) {
      return null;
    }

    const threshold = this.threshold;

    if (level > threshold) {
      if (this.aboveThreshold) {
        // Knock in progress: hold the Noise_Floor, no new event.
        return null;
      }
      this.aboveThreshold = true;
      this.refractoryUntil = t + REFRACTORY_MS;
      return { type: 'pulse', t, source: 'knock', channel: 0 };
    }

    // At or below threshold: the knock (if any) has ended; adapt the floor.
    this.aboveThreshold = false;
    this.noiseFloor += NOISE_FLOOR_ALPHA * (level - this.noiseFloor);
    return null;
  }
}
