import { defaultScheduler, type Scheduler } from './audio-types';

export interface Vibration {
  readonly isSupported: boolean;
  /** 30 ms pulse for a `down` event. */
  pulse(): void;
  /** Starts the repeating alarm pattern. */
  startAlarm(): void;
  /** Stops the alarm pattern and any vibration in progress. */
  stopAlarm(): void;
}

export interface VibrateTarget {
  vibrate?: (pattern: number | number[]) => boolean;
}

export const PULSE_MS = 30;
/** Vibrate, pause, vibrate, pause (ms). */
export const ALARM_PATTERN: readonly number[] = [500, 300, 500, 300];
const ALARM_PERIOD_MS = ALARM_PATTERN.reduce((a, b) => a + b, 0);

/** Implements speak-app R5.9 and R9.6; every call is skipped where `navigator.vibrate` is absent. */
export function createVibration(
  target: VibrateTarget | undefined = typeof navigator === 'undefined' ? undefined : navigator,
  scheduler: Scheduler = defaultScheduler,
): Vibration {
  const supported = typeof target?.vibrate === 'function';
  let timer: unknown = null;

  const vibrate = (p: number | number[]): void => {
    try {
      target?.vibrate?.(p);
    } catch {
      /* ignore */
    }
  };

  return {
    isSupported: supported,
    pulse() {
      if (supported) vibrate(PULSE_MS);
    },
    startAlarm() {
      if (!supported || timer !== null) return;
      vibrate([...ALARM_PATTERN]);
      timer = scheduler.setInterval(() => {
        vibrate([...ALARM_PATTERN]);
      }, ALARM_PERIOD_MS);
    },
    stopAlarm() {
      if (timer !== null) scheduler.clearInterval(timer);
      timer = null;
      if (supported) vibrate(0);
    },
  };
}
