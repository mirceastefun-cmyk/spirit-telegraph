import { describe, expect, it } from 'vitest';
import {
  createSpeechAdapter,
  matchesLanguage,
  type SynthLike,
  type UtteranceLike,
  type VoiceInfo,
} from './speech';
import { spokenAnswer } from '@/i18n/spoken-answers';

const voice = (voiceURI: string, lang: string): VoiceInfo => ({
  voiceURI,
  name: voiceURI,
  lang,
  default: false,
});

function setup(voices: VoiceInfo[], supported = true) {
  const log: string[] = [];
  const spoken: UtteranceLike[] = [];
  const synth: SynthLike = {
    speak: (u) => {
      log.push('speak');
      spoken.push(u as unknown as UtteranceLike);
    },
    cancel: () => {
      log.push('cancel');
    },
    getVoices: () => voices,
  };
  const adapter = createSpeechAdapter({
    synth: supported ? synth : null,
    createUtterance: (text) => ({ text, lang: '', rate: 1, pitch: 1, voice: null }),
  });
  return { adapter, log, spoken };
}

describe('matchesLanguage', () => {
  it('matches by primary subtag, case and separator insensitive', () => {
    expect(matchesLanguage('en-US', 'en')).toBe(true);
    expect(matchesLanguage('en_GB', 'en')).toBe(true);
    expect(matchesLanguage('ro', 'ro-RO')).toBe(true);
    expect(matchesLanguage('RO-ro', 'ro-RO')).toBe(true);
    expect(matchesLanguage('de-DE', 'en')).toBe(false);
    expect(matchesLanguage('eng-US', 'en')).toBe(false);
    expect(matchesLanguage('en-US', '')).toBe(false);
  });
});

describe('speech adapter', () => {
  const voices = [voice('de', 'de-DE'), voice('us', 'en-US'), voice('gb', 'en-GB'), voice('ro', 'ro-RO')];

  it('filters voices by language and reports availability', () => {
    const { adapter } = setup(voices);
    expect(adapter.voicesFor('en').map((v) => v.voiceURI)).toEqual(['us', 'gb']);
    expect(adapter.hasVoiceFor('ro-RO')).toBe(true);
    expect(adapter.hasVoiceFor('fr')).toBe(false);
  });

  it('uses the chosen voice, rate, pitch and language', () => {
    const { adapter, spoken } = setup(voices);
    const result = adapter.speak('Hello', { lang: 'en', voiceURI: 'gb', rate: 1.5, pitch: 0.8 });
    expect(result).toEqual({ spoken: true, usedDefaultVoice: false });
    expect(spoken[0]).toMatchObject({ text: 'Hello', lang: 'en-GB', rate: 1.5, pitch: 0.8 });
    expect((spoken[0]?.voice as VoiceInfo).voiceURI).toBe('gb');
  });

  it('picks the first matching voice when the chosen voice is for another language', () => {
    const { adapter, spoken } = setup(voices);
    adapter.speak('Salut', { lang: 'ro-RO', voiceURI: 'us' });
    expect((spoken[0]?.voice as VoiceInfo).voiceURI).toBe('ro');
  });

  it('falls back to the default voice when no voice matches', () => {
    const { adapter, spoken } = setup([voice('us', 'en-US')]);
    const result = adapter.speak('Salut', { lang: 'ro-RO' });
    expect(result).toEqual({ spoken: true, usedDefaultVoice: true });
    expect(spoken[0]?.voice).toBeNull();
    expect(spoken[0]?.lang).toBe('ro-RO');
  });

  it('cancels the current utterance before starting a new one', () => {
    const { adapter, log } = setup(voices);
    adapter.speak('One', { lang: 'en' });
    adapter.speak('Two', { lang: 'en' });
    expect(log).toEqual(['cancel', 'speak', 'cancel', 'speak']);
  });

  it('cancel() cancels speech', () => {
    const { adapter, log } = setup(voices);
    adapter.cancel();
    expect(log).toEqual(['cancel']);
  });

  it('does nothing when speechSynthesis is unavailable', () => {
    const { adapter } = setup(voices, false);
    expect(adapter.isSupported()).toBe(false);
    expect(adapter.hasVoiceFor('en')).toBe(false);
    expect(adapter.voicesFor('en')).toEqual([]);
    expect(adapter.speak('x', { lang: 'en' })).toEqual({ spoken: false, usedDefaultVoice: false });
    expect(() => adapter.cancel()).not.toThrow();
  });
});

describe('spokenAnswer', () => {
  it('returns Yes/No for English and Da/Nu for Romanian', () => {
    expect(spokenAnswer('en', 'yes')).toBe('Yes');
    expect(spokenAnswer('en', 'no')).toBe('No');
    expect(spokenAnswer('ro-RO', 'yes')).toBe('Da');
    expect(spokenAnswer('ro-RO', 'no')).toBe('Nu');
  });
});
