import { effectiveHoldThreshold } from '@/core/commands/long-hold-detector';
import type { HelpKnockDetector, TapProgress } from '@/core';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { AnswerToken, Thresholds, Token } from '@/core/signal/types';

/** The part of HelpKnockDetector the router uses. */
export type HelpKnockLike = Pick<HelpKnockDetector, 'feed'> & { reset?(): void };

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

/** The part of `TapDecoder` the router uses. */
export interface TapLike {
  feed(event: SignalEvent): Token[];
  tick(nowMs: number): Token[];
  readonly progress: TapProgress;
}

const IDLE_PROGRESS: TapProgress = { phase: 'idle', row: 0, column: 0 };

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
  /** Creates the tap-code decoder. Optional: without it tap spelling is unavailable. Implements knock-input R13 */
  readonly createTapDecoder?: () => TapLike;
  /** Read live, so toggling the setting does not need a new router. Default: off. */
  readonly getTapSpellingEnabled?: () => boolean;
  /** Called when the tap decoder's row/column progress changes (for the grid). */
  readonly onTapProgress?: (progress: TapProgress) => void;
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
  private tap: TapLike | null;
  private lastProgress: TapProgress = IDLE_PROGRESS;
  private lastT = 0;
  private calibrating = false;

  constructor(private readonly deps: SignalRouterDeps) {
    this.morse = deps.createMorseDecoder();
    this.yesNo = deps.createYesNoDecoder();
    this.tap = deps.createTapDecoder?.() ?? null;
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
    const tap = this.tapActive();
    if (tap) {
      // Tap spelling on the Spell screen: the 600 ms rule is bypassed; the decoder's own HELP
      // command (8+ knocks in one group) raises Help, even while blocked or calibrating.
      const quiet = this.calibrating || this.deps.isBlocked();
      this.handleTapTokens(tap.feed(event), !quiet);
      this.publishProgress(tap.progress);
      return;
    }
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

  /** The tap decoder when tap spelling is on and the Spell screen is active, else null. */
  private tapActive(): TapLike | null {
    if (!this.tap || !this.deps.getTapSpellingEnabled?.()) return null;
    return this.deps.getActiveScreen() === 'spell' ? this.tap : null;
  }

  /** HELP goes to the Help rule callback and never to the Spell_Bus; the rest is published if `publish`. */
  private handleTapTokens(tokens: Token[], publish: boolean): void {
    const rest: Token[] = [];
    for (const token of tokens) {
      if (token.kind === 'command' && token.name === 'HELP') this.deps.onHelpKnockRule?.();
      else rest.push(token);
    }
    if (publish && rest.length > 0) this.deps.onMorseTokens(rest);
  }

  private publishProgress(p: TapProgress): void {
    const l = this.lastProgress;
    if (l.phase === p.phase && l.row === p.row && l.column === p.column) return;
    this.lastProgress = p;
    this.deps.onTapProgress?.(p);
  }

  /** Call at least every 50 ms with `nowMs()`. Implements speak-app R4.4, R9.16 */
  tick(nowMs: number): void {
    if (this.calibrating) return;
    const screen = this.deps.getActiveScreen();
    this.deps.longHoldDetector.setLongHoldMs(
      effectiveHoldThreshold(screen, this.deps.getLongHoldMs(), this.morse.thresholds.longHoldMs),
    );
    if (this.deps.longHoldDetector.tick(nowMs)) this.deps.onLongHold();
    const tap = this.tapActive();
    if (tap) {
      this.handleTapTokens(tap.tick(nowMs), !this.deps.isBlocked());
      this.publishProgress(tap.progress);
    }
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
    this.tap = this.deps.createTapDecoder?.() ?? null;
    this.publishProgress(IDLE_PROGRESS);
    // The tap-spelling Help path never feeds the 600 ms detector, so its run could be stale when the
    // user leaves the Spell screen and still look recent. Restart it on every screen/blocked change.
    this.deps.helpKnockDetector?.reset?.();
    this.deps.longHoldDetector.feed({ type: 'up', t: this.lastT, source: 'switch', channel: 0 });
  }
}
