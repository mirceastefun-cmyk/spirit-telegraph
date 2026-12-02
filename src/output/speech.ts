import { appSoundActivity, browserNow, type SoundActivity } from './sound-activity';

/** Minimal view of a SpeechSynthesisVoice used by the adapter. */
export interface VoiceInfo {
  readonly voiceURI: string;
  readonly name: string;
  readonly lang: string;
  readonly default: boolean;
}

export interface SpeakOptions {
  /** BCP-47 language, for example `en` or `ro-RO`. */
  readonly lang: string;
  /** Preferred voice; ignored when it does not match `lang`. */
  readonly voiceURI?: string | null;
  /** 0.5 to 2.0 */
  readonly rate?: number;
  /** 0 to 2 */
  readonly pitch?: number;
}

export interface SpeakResult {
  /** False when speech is unavailable and nothing was spoken. */
  readonly spoken: boolean;
  /** True when no voice matched `lang` and the browser default voice was used. */
  readonly usedDefaultVoice: boolean;
}

/** Implements speak-app R7.1, R7.4, R7.5, R7.7 */
export interface SpeechAdapter {
  speak(text: string, options: SpeakOptions): SpeakResult;
  cancel(): void;
  isSupported(): boolean;
  hasVoiceFor(lang: string): boolean;
  voicesFor(lang: string): readonly VoiceInfo[];
  /**
   * Calls `listener` whenever the browser's voice list changes. Returns an unsubscribe
   * function; it is a no-op when speech is unsupported.
   * Implements speak-fixes R3.2, R3.3, R3.10
   */
  subscribeVoicesChanged(listener: () => void): () => void;
}

/** The parts of an utterance the adapter sets. */
export interface UtteranceLike {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  voice: unknown;
  onstart?: (() => void) | null;
  onend?: (() => void) | null;
  onerror?: (() => void) | null;
}

/** The parts of `speechSynthesis` the adapter uses. */
export interface SynthLike {
  speak(utterance: never): void;
  cancel(): void;
  getVoices(): readonly VoiceInfo[];
  addEventListener?(type: 'voiceschanged', listener: () => void): void;
  removeEventListener?(type: 'voiceschanged', listener: () => void): void;
}

export interface SpeechDeps {
  readonly synth: SynthLike | null;
  readonly createUtterance: (text: string) => UtteranceLike;
  /** Receives App_Sound start and end marks. Defaults to the shared tracker. */
  readonly activity?: SoundActivity;
  /** Clock in ms. Defaults to performance.now. */
  readonly now?: () => number;
}

function primarySubtag(lang: string): string {
  return lang.trim().toLowerCase().replace(/_/g, '-').split('-')[0] ?? '';
}

/**
 * True when `voiceLang` belongs to the language of `lang` (BCP-47 primary subtag match,
 * so `en` matches `en-US` and `ro-RO` matches `ro`).
 * Implements speak-app R7.3
 */
export function matchesLanguage(voiceLang: string, lang: string): boolean {
  const wanted = primarySubtag(lang);
  return wanted !== '' && primarySubtag(voiceLang) === wanted;
}

/** Implements speak-app R7.1, R7.3, R7.4, R7.5, R7.7 */
export function createSpeechAdapter(deps: SpeechDeps): SpeechAdapter {
  const { synth, createUtterance } = deps;
  const activity = deps.activity ?? appSoundActivity;
  const now = deps.now ?? browserNow;
  let endCurrent: (() => void) | null = null;

  const voicesFor = (lang: string): readonly VoiceInfo[] => {
    if (!synth) return [];
    return synth.getVoices().filter((v) => matchesLanguage(v.lang, lang));
  };

  return {
    isSupported: () => synth !== null,
    voicesFor,
    hasVoiceFor: (lang) => voicesFor(lang).length > 0,
    subscribeVoicesChanged: (listener) => {
      if (!synth?.addEventListener) return () => {};
      synth.addEventListener('voiceschanged', listener);
      return () => {
        synth.removeEventListener?.('voiceschanged', listener);
      };
    },
    cancel: () => {
      synth?.cancel();
      endCurrent?.();
    },
    speak: (text, options) => {
      if (!synth) return { spoken: false, usedDefaultVoice: false };
      const candidates = voicesFor(options.lang);
      const voice =
        candidates.find((v) => v.voiceURI === options.voiceURI) ?? candidates[0] ?? null;

      // R7.7: a new utterance cancels any utterance still being spoken.
      synth.cancel();
      endCurrent?.();
      const utterance = createUtterance(text);
      let open = false;
      const end = (): void => {
        if (!open) return;
        open = false;
        if (endCurrent === end) endCurrent = null;
        activity.markEnd(now());
      };
      const begin = (): void => {
        if (open) return;
        open = true;
        endCurrent = end;
        activity.markStart();
      };
      utterance.onstart = begin;
      utterance.onend = end;
      utterance.onerror = end;
      // Count as App_Sound from the call, since start can arrive late.
      begin();
      utterance.lang = voice ? voice.lang : options.lang;
      if (voice) utterance.voice = voice;
      if (options.rate !== undefined) utterance.rate = options.rate;
      if (options.pitch !== undefined) utterance.pitch = options.pitch;
      synth.speak(utterance as never);
      return { spoken: true, usedDefaultVoice: voice === null };
    },
  };
}

/** Builds the adapter on the browser's `speechSynthesis`; unsupported when it is absent. */
export function createBrowserSpeechAdapter(): SpeechAdapter {
  const hasSynth =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';
  return createSpeechAdapter({
    synth: hasSynth ? (window.speechSynthesis as unknown as SynthLike) : null,
    createUtterance: (text) => new SpeechSynthesisUtterance(text) as unknown as UtteranceLike,
  });
}
