import { effectiveHoldThreshold } from '@/core/commands/long-hold-detector';
import type { HelpKnockDetector } from '@/core';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { AnswerToken, Thresholds, Token } from '@/core/signal/types';

/** The part of HelpKnockDetector the router uses. */
export type HelpKnockLike = Pick<HelpKnockDetector, 'feed'>;

export type ScreenId = 'spell' | 'yesno' | 'phrases';

/** The part of `MorseDecoder` the router uses. */
export interface MorseLike {
  feed(event: SignalEvent): Token[];
  tick(nowMs: number): Token[];
  readonly thresholds: Pick<Thresholds, 'longHoldMs'>;
}

/** The part of `YesNoDecoder` the router uses. */
export interface YesNoLike {
  feed(event: SignalEvent): AnswerToken | null;
  tick(nowMs: number): AnswerToken | null;
}

/** The part of `LongHoldDetector` the router uses. */
export interface LongHoldLike {
  feed(event: SignalEvent): void;
  tick(nowMs: number): boolean;
  setLongHoldMs(ms: number): void;
}

/** The Phrases screen scanner; it only needs raw events and the clock. */
export interface ScannerLike {
  feed(event: SignalEvent): void;
  tick?(nowMs: number): void;
}

/** Implements speak-app R4 */
export interface SignalRouterDeps {
  /** Creates a fresh decoder; used at start and whenever partial state is discarded. */
  readonly createMorseDecoder: () => MorseLike;
  readonly createYesNoDecoder: () => YesNoLike;
  readonly longHoldDetector: LongHoldLike;
  readonly scanner: ScannerLike;
  readonly getActiveScreen: () => ScreenId;
  /** True while Settings, the Help alarm or the phrase edit form is open (R2.5, R9.12). */
  readonly isBlocked: () => boolean;
  /** The Long_Hold_Time setting in ms. */
  readonly getLongHoldMs: () => number;
  readonly onMorseTokens: (tokens: Token[]) => void;
  readonly onAnswer: (answer: AnswerToken) => void;
  /** Called once per qualifying hold on any screen, even while blocked (the app ignores it if the alarm is open). */
  readonly onLongHold: () => void;
  /** Sees every knock on every screen. Optional: without it the Help knock rule is off. Implements knock-input R11 */
  readonly helpKnockDetector?: HelpKnockLike;
  /** Called when the Help knock rule fires, even while blocked (the app ignores it if the alarm is open). */
  readonly onHelpKnockRule?: () => void;
}

/**
 * Routes signal events to the decoder of the active screen. The long-hold detector sees every event.
 * Contains no DOM access; time is passed in.
 *
 * Implements speak-app R2.5, R4.1, R4.2, R4.3, R4.4, R4.5, R4.6, R9.1, R9.16
 */
export class SignalRouter {
  private morse: MorseLike;
  private yesNo: YesNoLike;
  private lastT = 0;
  private calibrating = false;

  constructor(private readonly deps: SignalRouterDeps) {
    this.morse = deps.createMorseDecoder();
    this.yesNo = deps.createYesNoDecoder();
  }

  /**
   * Turns calibration mode on or off. While on, `feed` and `tick` skip the decoders, the long-hold
   * detector and the scanner, so calibration presses of any length make no tokens and no Help alarm.
   * Partial decoder state and any press the detector tracks are discarded on each change.
   *
   * Implements speak-fixes R1.16, R1.23
   */
  setCalibrating(value: boolean): void {
    if (this.calibrating === value) return;
    this.calibrating = value;
    this.onScreenChange();
  }

  /** Implements speak-app R4.1, R4.2, R4.3, R4.6, R2.5; speak-fixes R1.16 */
  feed(event: SignalEvent): void {
    this.lastT = event.t;
    if (event.source === 'knock') {
      this.feedKnock(event);
      return;
    }
    if (this.calibrating) return;
    this.deps.longHoldDetector.feed(event);
    if (this.deps.isBlocked()) return;
    switch (this.deps.getActiveScreen()) {
      case 'spell': {
        const tokens = this.morse.feed(event);
        if (tokens.length > 0) this.deps.onMorseTokens(tokens);
        break;
      }
      case 'yesno': {
        const answer = this.yesNo.feed(event);
        if (answer !== null) this.deps.onAnswer(answer);
        break;
      }
      case 'phrases':
        this.deps.scanner.feed(event);
        break;
    }
  }

  /**
   * Knock events: the Help rule sees every knock first; then yesno and phrases get it; spell ignores it.
   * Knocks never reach the long-hold detector.
   *
   * Implements knock-input R9, R10, R11
   */
  private feedKnock(event: SignalEvent): void {
    if (event.type === 'pulse' && this.deps.helpKnockDetector?.feed(event.t)) this.deps.onHelpKnockRule?.();
    if (this.calibrating || this.deps.isBlocked()) return;
    switch (this.deps.getActiveScreen()) {
      case 'yesno': {
        const answer = this.yesNo.feed(event);
        if (answer !== null) this.deps.onAnswer(answer);
        break;
      }
      case 'phrases':
        this.deps.scanner.feed(event);
        break;
      case 'spell':
        break;
    }
  }

  /** Call at least every 50 ms with `nowMs()`. Implements speak-app R4.4, R9.16 */
  tick(nowMs: number): void {
    if (this.calibrating) return;
    const screen = this.deps.getActiveScreen();
    this.deps.longHoldDetector.setLongHoldMs(
      effectiveHoldThreshold(screen, this.deps.getLongHoldMs(), this.morse.thresholds.longHoldMs),
    );
    if (this.deps.longHoldDetector.tick(nowMs)) this.deps.onLongHold();
    if (this.deps.isBlocked()) return;
    switch (screen) {
      case 'spell': {
        const tokens = this.morse.tick(nowMs);
        if (tokens.length > 0) this.deps.onMorseTokens(tokens);
        break;
      }
      case 'yesno': {
        const answer = this.yesNo.tick(nowMs);
        if (answer !== null) this.deps.onAnswer(answer);
        break;
      }
      case 'phrases':
        this.deps.scanner.tick?.(nowMs);
        break;
    }
  }

  /**
   * Discards partial decoder state (new decoders) and releases any press the detector tracks.
   * Also used when decoder settings change. Implements speak-app R4.5
   */
  onScreenChange(): void {
    this.morse = this.deps.createMorseDecoder();
    this.yesNo = this.deps.createYesNoDecoder();
    this.deps.longHoldDetector.feed({ type: 'up', t: this.lastT, source: 'switch', channel: 0 });
  }
}
