import { appSoundActivity, browserNow, type SoundActivity } from './sound-activity';
import {
  defaultAudioContextFactory,
  type AudioContextFactory,
  type AudioContextLike,
} from './audio-types';

export type SounderEdge = 'down' | 'up';

export interface Sounder {
  /** Plays a short generated click for a key edge. Never throws. */
  click(edge: SounderEdge): void;
}

const CLICK_HZ: Record<SounderEdge, number> = { down: 1800, up: 1200 };
const CLICK_SECONDS = 0.025;
const CLICK_GAIN = 0.25;

/** Implements speak-app R5.8: a Web Audio click for each down and up event. */
export function createSounder(
  factory: AudioContextFactory = defaultAudioContextFactory,
  activity: SoundActivity = appSoundActivity,
  now: () => number = browserNow,
): Sounder {
  let ctx: AudioContextLike | null = null;
  let failed = false;

  return {
    click(edge) {
      if (failed) return;
      try {
        ctx ??= factory();
        if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = CLICK_HZ[edge];
        gain.gain.setValueAtTime(CLICK_GAIN, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + CLICK_SECONDS);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + CLICK_SECONDS);
        activity.markBurst(now(), CLICK_SECONDS * 1000);
      } catch {
        failed = ctx === null;
      }
    },
  };
}
