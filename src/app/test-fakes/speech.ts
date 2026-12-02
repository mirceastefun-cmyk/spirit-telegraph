import type { SpeakOptions, SpeechAdapter, VoiceInfo } from '@/output/speech';

export interface FakeSpeechAdapter extends SpeechAdapter {
  readonly spoken: { text: string; options: SpeakOptions }[];
  /** Replaces the voice list without notifying listeners. */
  setVoices(voices: readonly VoiceInfo[]): void;
  /** Notifies every subscribed listener, as the browser's `voiceschanged` event does. */
  fireVoicesChanged(): void;
  /** Number of currently subscribed listeners. */
  listenerCount(): number;
}

function primary(lang: string): string {
  return lang.trim().toLowerCase().replace(/_/g, '-').split('-')[0] ?? '';
}

/** Test double for `SpeechAdapter` with controllable voices. Implements speak-fixes R3.2, R3.3, R3.10 */
export function createFakeSpeechAdapter(
  initialVoices: readonly VoiceInfo[] = [],
  supported = true,
): FakeSpeechAdapter {
  let voices = initialVoices;
  const listeners = new Set<() => void>();
  const spoken: FakeSpeechAdapter['spoken'] = [];
  const voicesFor = (lang: string): readonly VoiceInfo[] =>
    supported ? voices.filter((v) => primary(v.lang) === primary(lang)) : [];

  return {
    spoken,
    speak: (text, options) => {
      if (!supported) return { spoken: false, usedDefaultVoice: false };
      spoken.push({ text, options });
      return { spoken: true, usedDefaultVoice: voicesFor(options.lang).length === 0 };
    },
    cancel: () => undefined,
    isSupported: () => supported,
    voicesFor,
    hasVoiceFor: (lang) => voicesFor(lang).length > 0,
    subscribeVoicesChanged: (listener) => {
      if (!supported) return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setVoices: (next) => {
      voices = next;
    },
    fireVoicesChanged: () => {
      for (const l of [...listeners]) l();
    },
    listenerCount: () => listeners.size,
  };
}
