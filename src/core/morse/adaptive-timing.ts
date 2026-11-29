import type { Thresholds } from '../signal/types';

export type { Thresholds };

/** Implements signal-core R6 */
export interface AdaptiveTimingConfig {
  /** Starting unit duration in ms, [40, 3000]. */
  readonly initialUnitMs: number;
  /** Letter gap multiplier, [1.5, 6.0]. Default 1.75. */
  readonly letterGapFactor?: number;
  /** Word gap multiplier, [3.0, 12.0], strictly greater than letterGapFactor. Default 4.5. */
  readonly wordGapFactor?: number;
  /** EMA smoothing factor, [0.05, 0.5]. Default 0.15. */
  readonly alpha?: number;
  /** Accepted observations before estimates are trusted, [2, 20]. Default 6. */
  readonly warmUpCount?: number;
}

const MIN_UNIT_MS = 40;
const MAX_UNIT_MS = 3000;
const MIN_LONG_HOLD_MS = 3000;
const MIN_GAP_MS = 20;
const MAX_GAP_MS = 60000;

function checkRange(name: string, value: number, min: number, max: number): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a number in [${min}, ${max}], got ${value}`);
  }
}

/**
 * Online estimator of dot/dash durations and the gap thresholds derived from them.
 * Implements signal-core R6.1, R6.2, R6.3, R6.3a, R6.4, R6.4a, R6.5, R6.6, R6.7, R6.8, R6.9, R6.10
 */
export class AdaptiveTiming {
  private readonly initialUnitMs: number;
  private readonly letterGapFactor: number;
  private readonly wordGapFactor: number;
  private readonly alpha: number;
  private readonly warmUpCount: number;

  private dotMeanMs: number;
  private dashMeanMs: number;
  private intraGapMeanMs: number;
  private letterGapMeanMs: number;
  private wordGapMeanMs: number;
  private observed = 0;

  /** Implements signal-core R6.10 (validation) */
  constructor(config: AdaptiveTimingConfig) {
    const letterGapFactor = config.letterGapFactor ?? 1.75;
    const wordGapFactor = config.wordGapFactor ?? 4.5;
    const alpha = config.alpha ?? 0.15;
    const warmUpCount = config.warmUpCount ?? 6;

    checkRange('initialUnitMs', config.initialUnitMs, MIN_UNIT_MS, MAX_UNIT_MS);
    checkRange('letterGapFactor', letterGapFactor, 1.5, 6.0);
    checkRange('wordGapFactor', wordGapFactor, 3.0, 12.0);
    if (wordGapFactor <= letterGapFactor) {
      throw new RangeError(
        `wordGapFactor (${wordGapFactor}) must be strictly greater than letterGapFactor (${letterGapFactor})`,
      );
    }
    checkRange('alpha', alpha, 0.05, 0.5);
    checkRange('warmUpCount', warmUpCount, 2, 20);
    if (!Number.isInteger(warmUpCount)) {
      throw new RangeError(`warmUpCount must be an integer, got ${warmUpCount}`);
    }

    this.initialUnitMs = config.initialUnitMs;
    this.letterGapFactor = letterGapFactor;
    this.wordGapFactor = wordGapFactor;
    this.alpha = alpha;
    this.warmUpCount = warmUpCount;
    this.dotMeanMs = this.initialUnitMs;
    this.dashMeanMs = 3 * this.initialUnitMs;
    this.intraGapMeanMs = this.initialUnitMs;
    this.letterGapMeanMs = 3 * this.initialUnitMs;
    this.wordGapMeanMs = 7 * this.initialUnitMs;
  }

  /** Raw learned dot mean in ms (not warm-up adjusted). */
  get dotMean(): number {
    return this.dotMeanMs;
  }

  /** Raw learned dash mean in ms (not warm-up adjusted). */
  get dashMean(): number {
    return this.dashMeanMs;
  }

  /** Learned mean of the silence between elements of one letter, in ms. */
  get intraGapMean(): number {
    return this.intraGapMeanMs;
  }

  /** Learned mean of the silence between letters, in ms. */
  get letterGapMean(): number {
    return this.letterGapMeanMs;
  }

  /** Learned mean of the silence between words, in ms. */
  get wordGapMean(): number {
    return this.wordGapMeanMs;
  }

  /** Number of accepted observations. */
  get count(): number {
    return this.observed;
  }

  private get warmingUp(): boolean {
    return this.observed < this.warmUpCount;
  }

  private get effectiveDot(): number {
    return this.warmingUp ? this.initialUnitMs : this.dotMeanMs;
  }

  private get effectiveDash(): number {
    return this.warmingUp ? 3 * this.initialUnitMs : this.dashMeanMs;
  }

  /** Current estimated dot (unit) length in ms. Implements signal-core R6.8 */
  get unitMs(): number {
    return this.effectiveDot;
  }

  /**
   * Current thresholds, in ms. While warming up the gap thresholds are the configured factors times the
   * initial unit; afterwards they are the geometric means between neighbouring learned gap clusters.
   * Implements signal-core R6.3a, R6.4, R6.5, R6.7, R6.8
   */
  get thresholds(): Thresholds {
    const dot = this.effectiveDot;
    const dash = this.effectiveDash;
    const warm = this.warmingUp;
    return {
      dotDashThreshold: Math.sqrt(dot * dash),
      letterGapMin: warm
        ? this.letterGapFactor * dot
        : Math.sqrt(this.intraGapMeanMs * this.letterGapMeanMs),
      wordGapMin: warm
        ? this.wordGapFactor * dot
        : Math.sqrt(this.letterGapMeanMs * this.wordGapMeanMs),
      longHoldMs: Math.max(MIN_LONG_HOLD_MS, 3 * dash),
    };
  }

  /**
   * Observes a completed press duration in ms.
   * Presses at or beyond longHoldMs are discarded.
   * Implements signal-core R6.1, R6.2, R6.3, R6.4a, R6.6
   */
  observe(durationMs: number): void {
    const { dotDashThreshold, longHoldMs } = this.thresholds;
    if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs >= longHoldMs) return;

    if (durationMs < dotDashThreshold) {
      this.dotMeanMs = this.alpha * durationMs + (1 - this.alpha) * this.dotMeanMs;
    } else {
      this.dashMeanMs = this.alpha * durationMs + (1 - this.alpha) * this.dashMeanMs;
    }
    this.dotMeanMs = Math.min(MAX_UNIT_MS, Math.max(MIN_UNIT_MS, this.dotMeanMs));
    this.dashMeanMs = Math.max(this.dashMeanMs, 2 * this.dotMeanMs);
    this.observed += 1;
  }

  /**
   * Observes a silence between two accepted presses, in ms. The silence is assigned to the intra-letter,
   * letter or word cluster by the current gap thresholds and that cluster mean is updated by EMA.
   * Silences longer than 2 x wordGapMean (rest pauses) and invalid values are ignored.
   * Implements signal-core R6.11, R6.12, R6.13
   */
  observeGap(gapMs: number): void {
    if (!Number.isFinite(gapMs) || gapMs < 0) return;
    if (gapMs > 2 * this.wordGapMeanMs) return;
    const { letterGapMin, wordGapMin } = this.thresholds;
    const mix = (mean: number): number => this.alpha * gapMs + (1 - this.alpha) * mean;
    if (gapMs < letterGapMin) {
      this.intraGapMeanMs = Math.min(MAX_GAP_MS, Math.max(MIN_GAP_MS, mix(this.intraGapMeanMs)));
    } else if (gapMs < wordGapMin) {
      this.letterGapMeanMs = Math.min(MAX_GAP_MS, mix(this.letterGapMeanMs));
    } else {
      this.wordGapMeanMs = Math.min(MAX_GAP_MS, mix(this.wordGapMeanMs));
    }
    this.letterGapMeanMs = Math.max(this.letterGapMeanMs, 2 * this.intraGapMeanMs);
    this.wordGapMeanMs = Math.max(this.wordGapMeanMs, 1.5 * this.letterGapMeanMs);
  }

  /** Restores initial means and count. Implements signal-core R6.9 */
  reset(): void {
    this.dotMeanMs = this.initialUnitMs;
    this.dashMeanMs = 3 * this.initialUnitMs;
    this.intraGapMeanMs = this.initialUnitMs;
    this.letterGapMeanMs = 3 * this.initialUnitMs;
    this.wordGapMeanMs = 7 * this.initialUnitMs;
    this.observed = 0;
  }
}

