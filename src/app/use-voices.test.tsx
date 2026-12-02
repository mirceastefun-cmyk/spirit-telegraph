import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { VoiceInfo } from '@/output/speech';

import { createFakeSpeechAdapter } from './test-fakes/speech';
import { useVoices } from './use-voices';

const en: VoiceInfo = { voiceURI: 'en1', name: 'English', lang: 'en-US', default: true };
const ro: VoiceInfo = { voiceURI: 'ro1', name: 'Romana', lang: 'ro-RO', default: false };

describe('useVoices', () => {
  it('reports noVoice for an empty list', () => {
    const speech = createFakeSpeechAdapter([]);
    const { result } = renderHook(() => useVoices(speech, 'en'));
    expect(result.current.voices).toEqual([]);
    expect(result.current.noVoice).toBe(true);
  });

  it('clears noVoice when voices change and a voice appears', () => {
    const speech = createFakeSpeechAdapter([]);
    const { result } = renderHook(() => useVoices(speech, 'en'));
    expect(result.current.noVoice).toBe(true);
    act(() => {
      speech.setVoices([en]);
      speech.fireVoicesChanged();
    });
    expect(result.current.noVoice).toBe(false);
    expect(result.current.voices).toEqual([en]);
  });

  it('does not report noVoice when speech is unsupported', () => {
    const speech = createFakeSpeechAdapter([], false);
    const { result } = renderHook(() => useVoices(speech, 'en'));
    expect(result.current.noVoice).toBe(false);
  });

  it('removes its listener on unmount', () => {
    const speech = createFakeSpeechAdapter([en]);
    const { unmount } = renderHook(() => useVoices(speech, 'en'));
    expect(speech.listenerCount()).toBe(1);
    unmount();
    expect(speech.listenerCount()).toBe(0);
  });

  it('recomputes when the language changes', () => {
    const speech = createFakeSpeechAdapter([en]);
    const { result, rerender } = renderHook(({ lang }) => useVoices(speech, lang), {
      initialProps: { lang: 'en' },
    });
    expect(result.current.noVoice).toBe(false);
    rerender({ lang: 'ro-RO' });
    expect(result.current.noVoice).toBe(true);
    act(() => {
      speech.setVoices([en, ro]);
      speech.fireVoicesChanged();
    });
    expect(result.current.voices).toEqual([ro]);
    expect(result.current.noVoice).toBe(false);
  });
});
