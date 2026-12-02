/** Number of quick knocks that raises Help. Implements knock-input R11.1 */
const HELP_KNOCK_COUNT = 8;
/** A gap of this many ms or more ends the run. Implements knock-input R11.2 */
const HELP_KNOCK_GAP_MS = 600;

/**
 * Detects the Help rule: 8 knocks in a row, each less than 600 ms after the previous one.
 * Pure: time is supplied by the caller; the detector never reads a clock.
 *
 * Implements knock-input R11.1, R11.2, R11.5
 */
export class HelpKnockDetector {
  private count = 0;
  private lastT: number | null = null;

  /** Forgets the current run. Implements knock-input R13.9 */
  reset(): void {
    this.count = 0;
    this.lastT = null;
  }

  /**
   * Records a knock at `t` (ms). A gap of 600 ms or more restarts the count at 1.
   * Returns true while the current run has reached 8 knocks.
   *
   * Implements knock-input R11.1, R11.2, R11.5
   */
  feed(t: number): boolean {
    if (this.lastT !== null && t - this.lastT >= HELP_KNOCK_GAP_MS) {
      this.count = 0;
    }
    this.count += 1;
    this.lastT = t;
    return this.count >= HELP_KNOCK_COUNT;
  }
}
