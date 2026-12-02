import { useEffect, useRef, type RefObject } from 'react';
import { LongHoldDetector } from '@/core/commands/long-hold-detector';
import { MorseDecoder } from '@/core/morse/morse-decoder';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { AnswerToken, Thresholds, Token } from '@/core/signal/types';
import { YesNoDecoder } from '@/core/yesno/yesno-decoder';
import { attachSwitchInput } from '@/sensors/switch';
import { nowMs } from '@/sensors/clock';
import { SignalRouter, type ScannerLike, type ScreenId } from './signal-router';
import { useAppStore } from './store';

/** Tick period in ms; must stay at or below 50 (R4.4). */
export const TICK_INTERVAL_MS = 40;

export interface SignalInputOptions {
  readonly screen: ScreenId;
  /** True while Settings, the Help alarm or the phrase edit form is open. */
  readonly blocked: boolean;
  readonly keyRef: RefObject<HTMLButtonElement | null>;
  readonly scanner?: ScannerLike;
  readonly onLongHold?: () => void;
  /** Tokens from the MorseDecoder (Spell screen only). */
  readonly onMorseTokens?: (tokens: Token[]) => void;
  /**
   * Every raw signal event delivered to the Spell screen (not while blocked), with the
   * decoder's current thresholds read before the event is fed.
   */
  readonly onSignal?: (event: SignalEvent, thresholds: Thresholds | null) => void;
  /** Answers from the YesNoDecoder (Yes/No screen only). */
  readonly onAnswer?: (answer: AnswerToken) => void;
}

const NO_SCANNER: ScannerLike = { feed: () => undefined };

/**
 * Attaches the switch sensor, creates the router and runs the tick loop.
 * Implements speak-app R3.8, R4.1, R4.4, R4.5, R5.10
 */
export function useSignalInput(options: SignalInputOptions): void {
  const { screen, blocked, keyRef } = options;
  const twoSwitchMode = useAppStore((s) => s.settings.twoSwitchMode);
  const settleMs = useAppStore((s) => s.settings.settleMs);
  const typingSpeedMs = useAppStore((s) => s.settings.typingSpeedMs);

  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const routerRef = useRef<SignalRouter | null>(null);

  useEffect(() => {
    let morse: MorseDecoder | null = null;
    const router = new SignalRouter({
      createMorseDecoder: () => {
        morse = new MorseDecoder({
          mode: useAppStore.getState().settings.twoSwitchMode ? 'two-switch' : 'one-switch',
          initialUnitMs: typingSpeedMs,
        });
        return morse;
      },
      createYesNoDecoder: () =>
        new YesNoDecoder({ source: 'switch', settleMs: useAppStore.getState().settings.settleMs }),
      longHoldDetector: new LongHoldDetector({ longHoldMs: useAppStore.getState().settings.longHoldMs }),
      scanner: latest.current.scanner ?? NO_SCANNER,
      getActiveScreen: () => latest.current.screen,
      isBlocked: () => latest.current.blocked,
      getLongHoldMs: () => useAppStore.getState().settings.longHoldMs,
      onMorseTokens: (tokens) => latest.current.onMorseTokens?.(tokens),
      onAnswer: (answer) => latest.current.onAnswer?.(answer),
      onLongHold: () => latest.current.onLongHold?.(),
    });
    routerRef.current = router;
    const detach = attachSwitchInput(window, {
      twoSwitchMode,
      onEvent: (event) => {
        const current = latest.current;
        if (!current.blocked && current.screen === 'spell') {
          current.onSignal?.(event, (morse as MorseDecoder | null)?.thresholds ?? null);
        }
        router.feed(event);
      },
      getTelegraphKey: () => keyRef.current,
    });
    const timer = window.setInterval(() => router.tick(nowMs()), TICK_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
      detach();
      routerRef.current = null;
    };
  }, [twoSwitchMode, settleMs, typingSpeedMs, keyRef]);

  useEffect(() => {
    routerRef.current?.onScreenChange();
  }, [screen, blocked]);
}
