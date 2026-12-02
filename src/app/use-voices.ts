import { useEffect, useReducer } from "react";

import type { SpeechAdapter, VoiceInfo } from "@/output/speech";

export interface UseVoicesResult {
  /** Voices matching the language, read fresh on every render. */
  readonly voices: readonly VoiceInfo[];
  /** True when speech is supported but no voice matches the language. */
  readonly noVoice: boolean;
}

/**
 * Voices for `lang`, re-rendering whenever the adapter reports a voice list change.
 * Implements speak-fixes R3.1, R3.2, R3.3, R3.8
 */
export function useVoices(speech: SpeechAdapter, lang: string): UseVoicesResult {
  const [, bump] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    const unsubscribe = speech.subscribeVoicesChanged(bump);
    // Voices may have loaded between the first render and this subscription.
    bump();
    return unsubscribe;
  }, [speech]);

  const voices = speech.voicesFor(lang);
  return { voices, noVoice: speech.isSupported() && voices.length === 0 };
}
