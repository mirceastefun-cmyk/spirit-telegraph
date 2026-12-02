import type { SignalEvent } from '@/core/signal/signal-event';

export type ScannerListener = () => void;
export type SelectListener = (index: number) => void;

export interface ScannerOptions {
  /** Number of items to scan over. */
  readonly count: number;
  /** Time the highlight stays on one item, in ms (> 0). */
  readonly intervalMs: number;
}

/**
 * Pure-logic scanner for the Phrase_Board. The highlight moves to the next item every
 * interval and wraps after the last. A switch `down` selects the highlighted item and
 * restarts the scan from the first item. It reads no clock; time arrives through `tick`.
 *
 * Implements speak-app R10.3, R10.4, R10.5, R10.7, R10.14
 */
export class Scanner {
  private count: number;
  private intervalMs: number;
  private index = 0;
  private lastStepAt: number | null = null;
  private paused = false;
  private blocked = false;
  private readonly changeListeners = new Set<ScannerListener>();
  private readonly selectListeners = new Set<SelectListener>();

  constructor(options: ScannerOptions) {
    this.count = Math.max(0, Math.floor(options.count));
    this.intervalMs = Scanner.validInterval(options.intervalMs, 2000);
  }

  private static validInterval(ms: number, fallback: number): number {
    return Number.isFinite(ms) && ms > 0 ? ms : fallback;
  }

  /** Index of the highlighted item. */
  getIndex(): number {
    return this.index;
  }

  isPaused(): boolean {
    return this.paused;
  }

  isBlocked(): boolean {
    return this.blocked;
  }

  /** Subscribes to highlight, pause and block changes. Returns an unsubscribe function. */
  subscribe(listener: ScannerListener): () => void {
    this.changeListeners.add(listener);
    return () => void this.changeListeners.delete(listener);
  }

  /** Subscribes to selections made by a switch `down`. Returns an unsubscribe function. */
  onSelect(listener: SelectListener): () => void {
    this.selectListeners.add(listener);
    return () => void this.selectListeners.delete(listener);
  }

  setCount(count: number): void {
    const next = Math.max(0, Math.floor(count));
    if (next === this.count) return;
    this.count = next;
    if (this.index >= next) this.index = 0;
    this.emit();
  }

  /** Ignores non-positive or non-finite values. Implements speak-app R10.9 */
  setIntervalMs(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.intervalMs = ms;
  }

  /** While blocked (dialog or edit form open) the highlight does not move and `down` is ignored. */
  setBlocked(blocked: boolean): void {
    if (this.blocked === blocked) return;
    this.blocked = blocked;
    // The interval starts again when the block ends.
    this.lastStepAt = null;
    this.emit();
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.emit();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.lastStepAt = null;
    this.emit();
  }

  /** Highlights the first item and starts the interval again. Implements speak-app R10.5 */
  restart(): void {
    const changed = this.index !== 0;
    this.index = 0;
    this.lastStepAt = null;
    if (changed) this.emit();
  }

  /** Discards scan state: first item, running. Used when the Screen changes. */
  reset(): void {
    const changed = this.index !== 0 || this.paused;
    this.index = 0;
    this.paused = false;
    this.lastStepAt = null;
    if (changed) this.emit();
  }

  /** Advances the highlight when an interval has passed. */
  tick(nowMs: number): void {
    if (this.paused || this.blocked || this.count === 0) return;
    if (this.lastStepAt === null || nowMs < this.lastStepAt) {
      this.lastStepAt = nowMs;
      return;
    }
    if (nowMs - this.lastStepAt < this.intervalMs) return;
    this.lastStepAt = nowMs;
    this.index = (this.index + 1) % this.count;
    this.emit();
  }

  /**
   * A `down` event selects the highlighted item, restarts the scan and notifies selection
   * listeners. Other events are ignored. Implements speak-app R10.4, R10.5, R10.14
   */
  feed(event: SignalEvent): void {
    if (
      (event.type !== 'down' && event.type !== 'pulse') ||
      this.blocked ||
      this.count === 0
    )
      return;
    const selected = this.index;
    this.restart();
    this.selectListeners.forEach((l) => l(selected));
  }

  private emit(): void {
    this.changeListeners.forEach((l) => l());
  }
}
