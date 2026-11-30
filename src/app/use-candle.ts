import { useCallback, useEffect, useRef, useState } from 'react';

/** The flame returns to steady this long after it brightens (limit is 600 ms). */
export const CANDLE_HOLD_MS = 300;
const WINDOW_MS = 1000;
const MAX_CHANGES_PER_WINDOW = 3;

/**
 * Candle brightness state. Each flare is two brightness changes (up, then back to steady
 * after CANDLE_HOLD_MS). A flare starts only when at most one change happened in the last
 * second, so the total never exceeds three changes in any second.
 *
 * Implements speak-app R5.3, R5.4
 */
export function useCandle(): { lit: boolean; flare: () => void } {
  const [lit, setLit] = useState(false);
  const litRef = useRef(false);
  const changes = useRef<number[]>([]);
  const timer = useRef<number | null>(null);

  const record = useCallback((value: boolean) => {
    litRef.current = value;
    changes.current.push(Date.now());
    setLit(value);
  }, []);

  const flare = useCallback(() => {
    if (litRef.current) return;
    const now = Date.now();
    changes.current = changes.current.filter((t) => now - t < WINDOW_MS);
    if (changes.current.length > MAX_CHANGES_PER_WINDOW - 2) return;
    record(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      record(false);
    }, CANDLE_HOLD_MS);
  }, [record]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  return { lit, flare };
}
