/**
 * Single time base for sensors and decoder ticks.
 * `event.timeStamp` and `performance.now()` share one origin in browsers.
 * Implements speak-app R3.10, R4.4
 */

/** Event time in whole milliseconds. */
export function eventMs(e: Event): number {
  return Math.round(e.timeStamp);
}

/** Current time in whole milliseconds, for ticks and synthetic events. */
export function nowMs(): number {
  return Math.round(performance.now());
}
