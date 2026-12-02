import type { SignalEvent } from '@/core/signal/signal-event';
import type { Thresholds, Token } from '@/core/signal/types';
import type { TapProgress } from '@/core/tapcode/tap-decoder';

export type SignalListener = (event: SignalEvent, thresholds: Thresholds | null) => void;
export type TokenListener = (tokens: Token[]) => void;
export type ProgressListener = (progress: TapProgress) => void;

/**
 * Small publish/subscribe channel between the signal router (App) and the Spell screen.
 * Keeps the screen testable with synthetic events and tokens.
 *
 * Implements speak-app R5.1, R5.2, R5.3
 */
export interface SpellBus {
  emitSignal: SignalListener;
  emitTokens: TokenListener;
  /** Tap decoder row/column progress, for the Tap_Grid (knock-input R13.3). */
  emitProgress: ProgressListener;
  onSignal(listener: SignalListener): () => void;
  onTokens(listener: TokenListener): () => void;
  onProgress(listener: ProgressListener): () => void;
}

export function createSpellBus(): SpellBus {
  const signals = new Set<SignalListener>();
  const tokens = new Set<TokenListener>();
  const progress = new Set<ProgressListener>();
  return {
    emitSignal: (event, thresholds) => signals.forEach((l) => l(event, thresholds)),
    emitTokens: (list) => tokens.forEach((l) => l(list)),
    emitProgress: (p) => progress.forEach((l) => l(p)),
    onProgress: (listener) => {
      progress.add(listener);
      return () => void progress.delete(listener);
    },
    onSignal: (listener) => {
      signals.add(listener);
      return () => void signals.delete(listener);
    },
    onTokens: (listener) => {
      tokens.add(listener);
      return () => void tokens.delete(listener);
    },
  };
}
