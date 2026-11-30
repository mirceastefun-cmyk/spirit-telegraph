import type { SignalEvent } from '@/core/signal/signal-event';
import type { Thresholds, Token } from '@/core/signal/types';

export type SignalListener = (event: SignalEvent, thresholds: Thresholds | null) => void;
export type TokenListener = (tokens: Token[]) => void;

/**
 * Small publish/subscribe channel between the signal router (App) and the Spell screen.
 * Keeps the screen testable with synthetic events and tokens.
 *
 * Implements speak-app R5.1, R5.2, R5.3
 */
export interface SpellBus {
  emitSignal: SignalListener;
  emitTokens: TokenListener;
  onSignal(listener: SignalListener): () => void;
  onTokens(listener: TokenListener): () => void;
}

export function createSpellBus(): SpellBus {
  const signals = new Set<SignalListener>();
  const tokens = new Set<TokenListener>();
  return {
    emitSignal: (event, thresholds) => signals.forEach((l) => l(event, thresholds)),
    emitTokens: (list) => tokens.forEach((l) => l(list)),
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
