/** Playwright hook for the knock channel. Implements knock-input R7.5, R7.6 */
export interface KnockTestHook {
  /** Feeds one Level (0..1) captured at `t` ms. */
  injectLevel(level: number, t: number): void;
  /** Feeds a loud sample at `t`, then silence just after the refractory period. */
  injectKnock(t: number): void;
}

declare global {
  interface Window {
    __spiritTelegraphKnockTestHook?: KnockTestHook;
  }
}

const KNOCK_LEVEL = 1;
/** Slightly longer than the detector's 150 ms refractory period. */
const RELEASE_AFTER_MS = 160;

/**
 * Installs `window.__spiritTelegraphKnockTestHook`. Call it only behind
 * `import.meta.env.VITE_KNOCK_TEST_HOOK === '1'` so the deploy build drops it.
 */
export function installKnockTestHook(sensor: { injectLevel(level: number, t: number): void }): void {
  window.__spiritTelegraphKnockTestHook = {
    injectLevel: (level, t) => {
      sensor.injectLevel(level, t);
    },
    injectKnock: (t) => {
      sensor.injectLevel(KNOCK_LEVEL, t);
      sensor.injectLevel(0, t + RELEASE_AFTER_MS);
    },
  };
}

/**
 * Installs the hook only in builds made with VITE_KNOCK_TEST_HOOK=1. The
 * literal comparison lets Vite replace the condition and drop this code
 * from the normal build.
 */
export function installKnockTestHookIfEnabled(sensor: {
  injectLevel(level: number, t: number): void;
}): void {
  if (import.meta.env.VITE_KNOCK_TEST_HOOK === '1') {
    installKnockTestHook(sensor);
  }
}
