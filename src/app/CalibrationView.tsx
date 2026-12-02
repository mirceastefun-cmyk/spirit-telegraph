import { useEffect, useRef, useState } from 'react';
import { calibrationResult } from '@/core/morse/calibration';
import type { SignalEvent } from '@/core/signal/signal-event';
import { t } from '@/i18n/t';
import type { UiLanguage } from '@/i18n/t';

/** Number of presses a calibration collects. */
export const CALIBRATION_PRESSES = 5;

export interface CalibrationViewProps {
  readonly lang: UiLanguage;
  /** Subscribes to raw signal events; returns an unsubscribe function. */
  readonly onSignal: (listener: (event: SignalEvent) => void) => () => void;
  readonly onComplete: (durationsMs: number[]) => void;
  readonly onCancel: () => void;
}

/** Replaces `{0}` in a template with the given value. */
export function interpolate(template: string, value: string | number): string {
  return template.split('{0}').join(String(value));
}

/**
 * Guided calibration: the user presses the key 5 times and the view reports the raw durations.
 * No time limit and no animation; progress is text and announced politely.
 *
 * Implements speak-fixes R1.15, R1.16, R1.17, R1.18, R1.20, R1.21, R1.22, R1.23, R5.3, R5.6, R5.7, R5.8, R6.4
 */
export function CalibrationView({ lang, onSignal, onComplete, onCancel }: CalibrationViewProps) {
  const [count, setCount] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  const latest = useRef({ lang, onComplete, onCancel });
  useEffect(() => {
    latest.current = { lang, onComplete, onCancel };
  });

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    const durations: number[] = [];
    let downAt: number | null = null;
    let done = false;
    const off = onSignal((event) => {
      if (done) return;
      if (event.type === 'down') {
        downAt = event.t;
        return;
      }
      if (event.type !== 'up' || downAt === null) return;
      durations.push(event.t - downAt);
      downAt = null;
      const n = durations.length;
      setCount(n);
      const current = latest.current;
      if (n >= CALIBRATION_PRESSES) {
        done = true;
        setAnnouncement(
          interpolate(t(current.lang, 'calibration.result'), calibrationResult(durations)),
        );
        current.onComplete([...durations]);
      } else {
        setAnnouncement(`${t(current.lang, 'calibration.progressPrefix')} ${n} / ${CALIBRATION_PRESSES}`);
      }
    });
    return off;
  }, [onSignal]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        latest.current.onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <section className="calibration-view" aria-labelledby="calibration-instruction">
      <p id="calibration-instruction" className="calibration-instruction">
        {t(lang, 'calibration.instruction')}
      </p>
      <p className="calibration-progress">
        {t(lang, 'calibration.progressPrefix')}: {count} / {CALIBRATION_PRESSES}
      </p>
      <div aria-live="polite" role="status" className="calibration-announcer">
        {announcement}
      </div>
      <button
        type="button"
        className="app-button"
        style={{ minHeight: 96 }}
        ref={cancelRef}
        onClick={onCancel}
      >
        {t(lang, 'calibration.cancel')}
      </button>
    </section>
  );
}
