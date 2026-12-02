import { appSoundActivity, browserNow, type SoundActivity } from './sound-activity';
import {
  defaultAudioContextFactory,
  defaultScheduler,
  type AudioContextFactory,
  type AudioContextLike,
  type Scheduler,
} from './audio-types';

export interface Alarm {
  /** Starts the repeating Bell_Sound at the given volume (0 to 1). */
  start(volume: number): void;
  /** Stops the Bell_Sound and its repetition. */
  stop(): void;
  /** Changes the volume for later rings. */
  setVolume(volume: number): void;
  /** Call on any user input: retries the bell if audio was blocked. */
  retryIfBlocked(): void;
  readonly isActive: boolean;
  /** True while the browser has refused to play the bell. */
  readonly isBlocked: boolean;
}

/** Interval between bell rings; R9.5 allows at most 3 s. */
export const BELL_INTERVAL_MS = 2500;

const PARTIALS: ReadonlyArray<readonly [ratio: number, level: number]> = [
  [1, 1],
  [2.76, 0.5],
  [5.4, 0.25],
];
const BASE_HZ = 660;
const RING_SECONDS = 1.6;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** Implements speak-app R9.5 and R9.14: generated bell, repeated, volume setting, blocked-audio retry. */
export function createAlarm(
  factory: AudioContextFactory = defaultAudioContextFactory,
  scheduler: Scheduler = defaultScheduler,
  activity: SoundActivity = appSoundActivity,
  now: () => number = browserNow,
): Alarm {
  let ctx: AudioContextLike | null = null;
  let active = false;
  let blocked = false;
  let volume = 1;
  let timer: unknown = null;
  let generation = 0;

  function playTone(c: AudioContextLike): void {
    const t = c.currentTime;
    for (const [ratio, level] of PARTIALS) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = BASE_HZ * ratio;
      gain.gain.setValueAtTime(volume * level * 0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + RING_SECONDS);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t);
      osc.stop(t + RING_SECONDS);
    }
  }

  async function ring(): Promise<void> {
    const mine = generation;
    try {
      ctx ??= factory();
      if (ctx.state !== 'running') await ctx.resume();
      if (mine !== generation || !active) return;
      if (ctx.state !== 'running') {
        blocked = true;
        return;
      }
      playTone(ctx);
      activity.markBurst(now(), RING_SECONDS * 1000);
      blocked = false;
    } catch {
      if (mine === generation) blocked = true;
    }
  }

  return {
    start(v) {
      if (active) return;
      active = true;
      generation += 1;
      volume = clamp01(v);
      void ring();
      timer = scheduler.setInterval(() => {
        if (!blocked) void ring();
      }, BELL_INTERVAL_MS);
    },
    stop() {
      active = false;
      blocked = false;
      generation += 1;
      if (timer !== null) scheduler.clearInterval(timer);
      timer = null;
    },
    setVolume(v) {
      volume = clamp01(v);
    },
    retryIfBlocked() {
      if (active && blocked) void ring();
    },
    get isActive() {
      return active;
    },
    get isBlocked() {
      return blocked;
    },
  };
}
