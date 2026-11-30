import type { SignalEvent } from '../signal/signal-event';

/** Implements speak-app R9.1 */
export interface LongHoldDetectorConfig {
  /** Hold duration that counts as a long hold, in ms. Must be positive and finite. */
  readonly longHoldMs: number;
}

function assertValidMs(ms: number): void {
  if (!Number.isFinite(ms) || ms <= 0) {
    throw new RangeError('longHoldMs must be a positive finite number');
  }
}

/**
 * Detects a long press from raw `down`/`up` events, independent of any decoder.
 * Time is supplied by the caller; the detector never reads a clock.
 *
 * Implements speak-app R9.1, R9.16
 */
export class LongHoldDetector {
  private longHoldMs: number;
  private downAt: number | null = null;
  private fired = false;

  /** Implements speak-app R9.1 */
  constructor(config: LongHoldDetectorConfig) {
    assertValidMs(config.longHoldMs);
    this.longHoldMs = config.longHoldMs;
  }

  /** Changes the threshold; applies to the current press and later presses. Implements speak-app R9.16 */
  setLongHoldMs(ms: number): void {
    assertValidMs(ms);
    this.longHoldMs = ms;
  }

  /**
   * `down` starts a press (a repeated `down` while held is ignored); `up` cancels it.
   * Implements speak-app R9.1
   */
  feed(event: SignalEvent): void {
    if (event.type === 'down') {
      if (this.downAt === null) {
        this.downAt = event.t;
        this.fired = false;
      }
    } else if (event.type === 'up') {
      this.downAt = null;
      this.fired = false;
    }
  }

  /**
   * Returns true once, at the first tick at or after `downAt + longHoldMs`, then false until the next press.
   * Implements speak-app R9.1
   */
  tick(nowMs: number): boolean {
    if (this.downAt === null || this.fired) return false;
    if (nowMs - this.downAt < this.longHoldMs) return false;
    this.fired = true;
    return true;
  }
}

/**
 * Threshold the router applies to the detector for the active screen. On `spell` it is never below the
 * decoder's own HELP threshold, so a long dash does not open the alarm.
 *
 * Implements speak-app R9.1, R9.16
 */
export function effectiveHoldThreshold(
  screen: 'spell' | 'yesno' | 'phrases',
  longHoldTimeMs: number,
  morseLongHoldMs: number,
): number {
  return screen === 'spell' ? Math.max(longHoldTimeMs, morseLongHoldMs) : longHoldTimeMs;
}
