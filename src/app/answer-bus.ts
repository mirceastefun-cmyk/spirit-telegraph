import type { AnswerToken } from '@/core/signal/types';

export type AnswerListener = (answer: AnswerToken) => void;

/**
 * Small publish/subscribe channel between the signal router (App) and the Yes/No screen.
 *
 * Implements speak-app R8.2
 */
export interface AnswerBus {
  emitAnswer: AnswerListener;
  onAnswer(listener: AnswerListener): () => void;
}

export function createAnswerBus(): AnswerBus {
  const listeners = new Set<AnswerListener>();
  return {
    emitAnswer: (answer) => listeners.forEach((l) => l(answer)),
    onAnswer: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
