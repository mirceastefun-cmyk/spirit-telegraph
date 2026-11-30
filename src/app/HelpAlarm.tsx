import { useEffect, useRef, type RefObject } from 'react';
import { HELP_SPOKEN } from '@/i18n/spoken-answers';
import { t } from '@/i18n/t';
import type { Alarm } from '@/output/alarm';
import type { SpeechAdapter } from '@/output/speech';
import type { Vibration } from '@/output/vibration';
import { nowMs } from '@/sensors/clock';
import { attachSwitchInput } from '@/sensors/switch';
import { useAppStore } from './store';

/** A press must last this long to close the alarm (R9.9). */
export const DISMISS_HOLD_MS = 2000;
const CHECK_INTERVAL_MS = 50;

export interface HelpAlarmProps {
  /** True when opened from the Settings "Test alarm" button (R9.15). */
  readonly test: boolean;
  readonly speech: SpeechAdapter;
  readonly alarm: Alarm;
  readonly vibration: Vibration;
  readonly onClose: () => void;
  /** Receives focus on close when the previously focused element is gone. */
  readonly fallbackFocusRef?: RefObject<HTMLElement | null>;
  /** Clock in ms; injectable for tests. */
  readonly now?: () => number;
}

/**
 * Full-viewport Help alarm. Listens to the switch itself while open (the router sends nothing
 * to the decoders, R9.12), so only a press that began after opening and lasts 2000 ms closes it.
 *
 * Implements speak-app R9.3, R9.4, R9.5, R9.6, R9.7, R9.8, R9.9, R9.10, R9.11, R9.13, R9.14, R9.15
 */
export function HelpAlarm({
  test,
  speech,
  alarm,
  vibration,
  onClose,
  fallbackFocusRef,
  now = nowMs,
}: HelpAlarmProps) {
  const lang = useAppStore((s) => s.settings.uiLanguage);
  const volume = useAppStore((s) => s.settings.alarmVolume);
  const vibrationOn = useAppStore((s) => s.settings.vibrationOn);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const spokenRef = useRef(false);
  const announceRef = useRef<HTMLDivElement | null>(null);

  const latest = useRef({ onClose, now, fallbackFocusRef });
  useEffect(() => {
    latest.current = { onClose, now, fallbackFocusRef };
  });

  // Start and stop the bell, vibration and speech; move focus in and back out.
  useEffect(() => {
    const previous = document.activeElement;
    containerRef.current?.focus();
    const state = useAppStore.getState().settings;
    alarm.start(state.alarmVolume);
    if (state.vibrationOn) vibration.startAlarm();
    if (!spokenRef.current) {
      spokenRef.current = true;
      speech.speak(HELP_SPOKEN[state.speechLanguage], {
        lang: state.speechLanguage,
        voiceURI: state.voiceURI,
        rate: state.rate,
      });
    }
    return () => {
      alarm.stop();
      vibration.stopAlarm();
      if (previous instanceof HTMLElement && previous !== document.body && previous.isConnected) {
        previous.focus();
      } else {
        latest.current.fallbackFocusRef?.current?.focus();
      }
    };
  }, [alarm, vibration, speech]);

  useEffect(() => {
    alarm.setVolume(volume);
  }, [alarm, volume]);

  useEffect(() => {
    if (!vibrationOn) vibration.stopAlarm();
  }, [vibration, vibrationOn]);

  useEffect(() => {
    // Filled after mount so the already-present live region announces it.
    if (announceRef.current) {
      announceRef.current.textContent = t(lang, test ? 'help.announce.test' : 'help.announce');
    }
  }, [lang, test]);

  // Dismissal by a press that began after opening and lasts 2000 ms (R9.9, R9.11).
  useEffect(() => {
    let downAt: number | null = null;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      latest.current.onClose();
    };
    const detach = attachSwitchInput(window, {
      twoSwitchMode: false,
      onEvent: (event) => {
        if (event.type === 'down') {
          downAt = latest.current.now();
        } else if (event.type === 'up') {
          const started = downAt;
          downAt = null;
          if (started !== null && latest.current.now() - started >= DISMISS_HOLD_MS) close();
        }
      },
    });
    const timer = window.setInterval(() => {
      if (downAt !== null && latest.current.now() - downAt >= DISMISS_HOLD_MS) close();
    }, CHECK_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      detach();
    };
  }, []);

  // Any user input retries a Bell_Sound the browser blocked (R9.14).
  useEffect(() => {
    const retry = () => alarm.retryIfBlocked();
    window.addEventListener('keydown', retry, true);
    window.addEventListener('pointerdown', retry, true);
    return () => {
      window.removeEventListener('keydown', retry, true);
      window.removeEventListener('pointerdown', retry, true);
    };
  }, [alarm]);

  return (
    <div
      ref={containerRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="help-alarm-title"
      tabIndex={-1}
      className="help-alarm"
      data-test={test ? 'true' : 'false'}
    >
      <h2 id="help-alarm-title" className="help-alarm-title">
        {t(lang, 'help.title')}
      </h2>
      {test && <p className="help-alarm-test">{t(lang, 'help.test')}</p>}
      <p className="help-alarm-hint">{t(lang, 'help.hint')}</p>
      <button type="button" className="app-button help-alarm-button" onClick={onClose}>
        {t(lang, 'help.imHere')}
      </button>
      <div ref={announceRef} aria-live="assertive" className="help-alarm-announce" />
    </div>
  );
}
