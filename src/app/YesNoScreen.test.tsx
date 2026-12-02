import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import { YesNoDecoder } from '@/core/yesno/yesno-decoder';
import type { SpeakOptions, SpeechAdapter } from '@/output/speech';
import { createAnswerBus } from './answer-bus';
import { DEFAULT_SETTINGS } from './storage-adapter';
import { createFakeSpeechAdapter } from './test-fakes/speech';
import { useAppStore } from './store';
import { ANSWER_HISTORY_LIMIT, YesNoScreen } from './YesNoScreen';

// jsdom here has no usable localStorage; install one before the store module loads.
vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    },
  });
});

const SETTLE_MS = 1500;
const down = (t: number): SignalEvent => ({ type: 'down', t, source: 'switch', channel: 0 });

function setup(opts: { hasVoice?: boolean; speech?: SpeechAdapter } = {}) {
  const spoken: { text: string; options: SpeakOptions }[] = [];
  const localSpeech: SpeechAdapter = {
    speak: (text, options) => {
      spoken.push({ text, options });
      return { spoken: true, usedDefaultVoice: false };
    },
    cancel: () => undefined,
    isSupported: () => true,
    hasVoiceFor: () => opts.hasVoice ?? true,
    voicesFor: (lang) =>
      (opts.hasVoice ?? true)
        ? [{ voiceURI: 'fake', name: 'Fake', lang, default: true }]
        : [],
    subscribeVoicesChanged: () => () => undefined,
  };
  const speech = opts.speech ?? localSpeech;
  const bus = createAnswerBus();
  const keyRef = createRef<HTMLButtonElement>();
  const feeds: SignalEvent[] = [];
  render(
    <>
      <YesNoScreen bus={bus} speech={speech} keyRef={keyRef} />
      <button type="button" ref={keyRef}>
        key
      </button>
    </>,
  );
  // A fake timeline: presses go through a real decoder, then time moves past the settle window.
  const decoder = new YesNoDecoder({ source: 'switch', settleMs: SETTLE_MS });
  let clock = 0;
  const answerWith = (presses: number) => {
    clock += SETTLE_MS * 2;
    for (let i = 0; i < presses; i += 1) {
      clock += 300;
      const event = down(clock);
      feeds.push(event);
      const early = decoder.feed(event);
      if (early) act(() => bus.emitAnswer(early));
    }
    clock += SETTLE_MS;
    const token = decoder.tick(clock);
    if (token) act(() => bus.emitAnswer(token));
  };
  return { spoken, answerWith, keyRef, feeds };
}

beforeEach(() => {
  act(() => {
    useAppStore.setState({ settings: { ...DEFAULT_SETTINGS } });
  });
});

describe('YesNoScreen', () => {
  it('shows the knock hint only when knockEnabled is true', () => {
    setup();
    expect(screen.queryByText('Knock once for YES. Knock twice for NO.')).toBeNull();
    act(() => {
      useAppStore.setState({ settings: { ...DEFAULT_SETTINGS, knockEnabled: true } });
    });
    expect(screen.getByText('Knock once for YES. Knock twice for NO.')).toBeTruthy();
  });

  it('shows YES for one knock and NO for two knocks once the settle time passes', () => {
    const spoken: string[] = [];
    const speech = createFakeSpeechAdapter();
    speech.setVoices([{ voiceURI: 'en', name: 'English', lang: 'en-US', default: true }]);
    const bus = createAnswerBus();
    render(<YesNoScreen bus={bus} speech={speech} keyRef={createRef<HTMLButtonElement>()} />);
    const decoder = new YesNoDecoder({ settleMs: SETTLE_MS });
    const knock = (t: number): SignalEvent => ({ type: 'pulse', t, source: 'knock', channel: 0 });
    const run = (times: number[]) => {
      for (const t of times) decoder.feed(knock(t));
      const token = decoder.tick((times[times.length - 1] ?? 0) + SETTLE_MS);
      if (token) act(() => bus.emitAnswer(token));
    };
    run([1000]);
    spoken.push(screen.getByTestId('yesno-answer').textContent ?? '');
    run([10_000, 10_300]);
    spoken.push(screen.getByTestId('yesno-answer').textContent ?? '');
    expect(spoken).toEqual(['✓YES', '✕NO']);
  });

  it('shows the hint and the question field', () => {
    setup();
    expect(screen.getByText('One signal means YES. Two signals mean NO.')).toBeTruthy();
    expect(screen.getByLabelText('Question (optional)')).toBeTruthy();
  });

  it('one press shows YES with a check mark, announces it politely and speaks it', () => {
    const s = setup();
    s.answerWith(1);
    const region = screen.getByTestId('yesno-answer');
    expect(region.textContent).toBe('✓YES');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(s.spoken.map((x) => x.text)).toEqual(['Yes']);
    expect(s.spoken[0]?.options.lang).toBe('en');
  });

  it('two presses show NO with a cross mark and speak it', () => {
    const s = setup();
    s.answerWith(2);
    expect(screen.getByTestId('yesno-answer').textContent).toBe('✕NO');
    expect(s.spoken.map((x) => x.text)).toEqual(['No']);
  });

  it('speaks Da and Nu when the speech language is Romanian', () => {
    act(() => {
      useAppStore.setState({ settings: { ...DEFAULT_SETTINGS, speechLanguage: 'ro-RO' } });
    });
    const s = setup();
    s.answerWith(1);
    s.answerWith(2);
    expect(s.spoken.map((x) => x.text)).toEqual(['Da', 'Nu']);
  });

  it('keeps only the last 5 answers, newest first, with the question text', async () => {
    const s = setup();
    await userEvent.type(screen.getByLabelText('Question (optional)'), 'Are you cold?');
    s.answerWith(1);
    for (let i = 0; i < ANSWER_HISTORY_LIMIT + 2; i += 1) s.answerWith(2);
    const items = within(screen.getByTestId('yesno-history')).getAllByRole('listitem');
    expect(items).toHaveLength(ANSWER_HISTORY_LIMIT);
    expect(items.every((li) => li.textContent?.includes('NO'))).toBe(true);
    expect(items[0]?.textContent).toContain('Are you cold?');
  });

  it('Enter in the question field moves focus to the key and feeds no decoder', async () => {
    const s = setup();
    const input = screen.getByLabelText('Question (optional)');
    await userEvent.type(input, 'Hello{Enter}');
    expect(document.activeElement).toBe(s.keyRef.current);
    expect(s.feeds).toHaveLength(0);
    expect(screen.getByText('No answers yet.')).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe('Hello');
  });

  it('"New question" clears the answer and the field and focuses the field', async () => {
    const s = setup();
    const input = screen.getByLabelText('Question (optional)') as HTMLInputElement;
    await userEvent.type(input, 'Thirsty?');
    s.answerWith(1);
    await userEvent.click(screen.getByRole('button', { name: 'New question' }));
    expect(input.value).toBe('');
    expect(screen.getByTestId('yesno-answer').textContent).toBe('Waiting for an answer…');
    expect(document.activeElement).toBe(input);
  });

  it('hides the voice notice once a matching voice appears after voiceschanged', () => {
    const speech = createFakeSpeechAdapter();
    setup({ speech });
    expect(screen.getByText(/No voice for this language/)).toBeTruthy();
    speech.setVoices([{ voiceURI: 'en', name: 'English', lang: 'en-US', default: true }]);
    act(() => speech.fireVoicesChanged());
    expect(screen.queryByText(/No voice for this language/)).toBeNull();
  });
  it('shows the voice notice when no voice exists for the language', () => {
    setup({ hasVoice: false });
    expect(screen.getByText(/No voice for this language was found/)).toBeTruthy();
  });
});
