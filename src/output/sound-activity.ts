/** Length of the Sound_Guard tail after App_Sound ends. Implements knock-input R8.2 */
export const SOUND_GUARD_TAIL_MS = 300;

/** Tracks App_Sound (speech, sounder click, Help alarm). Time is always passed in. */
export interface SoundActivity {
  /** A sound of unknown length began (balanced by `markEnd`). */
  markStart(): void;
  /** A sound began with `markStart` ended at `t` ms. Extra calls are ignored. */
  markEnd(t: number): void;
  /** A sound of known length starts at `t` and lasts `durationMs`. */
  markBurst(t: number, durationMs: number): void;
  /** True while a `markStart` sound has not ended. */
  isPlaying(): boolean;
  /** Time the latest sound ended or is scheduled to end; -Infinity if none. */
  lastEndMs(): number;
  /** True while sound plays or less than 300 ms have passed since it ended. */
  isGuarded(nowMs: number): boolean;
}

/** Implements knock-input R8.1, R8.2, R8.4 */
export function createSoundActivity(): SoundActivity {
  let open = 0;
  let lastEnd = Number.NEGATIVE_INFINITY;
  return {
    markStart() {
      open += 1;
    },
    markEnd(t) {
      if (open > 0) open -= 1;
      if (t > lastEnd) lastEnd = t;
    },
    markBurst(t, durationMs) {
      const end = t + Math.max(0, durationMs);
      if (end > lastEnd) lastEnd = end;
    },
    isPlaying: () => open > 0,
    lastEndMs: () => lastEnd,
    isGuarded: (nowMs) => open > 0 || nowMs < lastEnd + SOUND_GUARD_TAIL_MS,
  };
}

/** Shared tracker used by the app's speech, sounder and alarm adapters. */
export const appSoundActivity: SoundActivity = createSoundActivity();

/** Browser clock for adapters; tests inject their own. */
export const browserNow = (): number => performance.now();
