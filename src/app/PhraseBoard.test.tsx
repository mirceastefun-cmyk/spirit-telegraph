import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { SpeakOptions, SpeechAdapter } from '@/output/speech';
import { PhraseBoard } from './PhraseBoard';
import { Scanner } from './scanner';
import { DEFAULT_PHRASES, DEFAULT_SETTINGS } from './storage-adapter';
import { createFakeSpeechAdapter } from './test-fakes/speech';
import { useAppStore } from './store';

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

const down = (t: number): SignalEvent => ({ type: 'down', t, source: 'switch', channel: 0 });

function Harness({ scanner, speech }: { scanner: Scanner; speech: SpeechAdapter }) {
  const [editing, setEditing] = useState(false);
  return (
    <PhraseBoard
      scanner={scanner}
      speech={speech}
      editing={editing}
      onEditingChange={setEditing}
    />
  );
}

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
  const scanner = new Scanner({ count: 9, intervalMs: 1000 });
  render(<Harness scanner={scanner} speech={speech} />);
  return { spoken, scanner };
}

beforeEach(() => {
  act(() => {
    useAppStore.setState({
      settings: { ...DEFAULT_SETTINGS },
      phrases: DEFAULT_PHRASES.map((p) => ({ ...p })),
    });
  });
});

describe('PhraseBoard', () => {
  it('shows 9 phrases in the speech language', () => {
    setup();
    expect(screen.getAllByRole('listitem')).toHaveLength(9);
    expect(screen.getByRole('button', { name: /I'm in pain/ })).toBeTruthy();
    act(() => {
      useAppStore.setState({ settings: { ...DEFAULT_SETTINGS, speechLanguage: 'ro-RO' } });
    });
    expect(screen.getByRole('button', { name: /Mă doare/ })).toBeTruthy();
  });

  it('marks the highlighted phrase with a text marker and moves it when the scanner steps', () => {
    const s = setup();
    const items = () => screen.getAllByRole('button').filter((b) => b.classList.contains('phrase-item'));
    expect(items()[0]?.getAttribute('aria-current')).toBe('true');
    expect(items()[0]?.textContent).toContain('▶');
    act(() => {
      s.scanner.tick(0);
      s.scanner.tick(1000);
    });
    expect(items()[0]?.getAttribute('aria-current')).toBeNull();
    expect(items()[1]?.getAttribute('aria-current')).toBe('true');
  });

  it('a switch down speaks the highlighted phrase, shows it and restarts the scan', () => {
    const s = setup();
    act(() => {
      s.scanner.tick(0);
      s.scanner.tick(1000);
      s.scanner.feed(down(1100));
    });
    expect(s.spoken.map((x) => x.text)).toEqual(['Water, please']);
    expect(s.spoken[0]?.options.lang).toBe('en');
    expect(screen.getByTestId('phrase-message').textContent).toContain('Water, please');
    expect(s.scanner.getIndex()).toBe(0);
  });

  it('a knock speaks the highlighted phrase and restarts the scan', () => {
    const s = setup();
    act(() => {
      s.scanner.tick(0);
      s.scanner.tick(1000);
      s.scanner.tick(2000);
      s.scanner.feed({ type: 'pulse', t: 2100, source: 'knock', channel: 0 });
    });
    expect(s.spoken.map((x) => x.text)).toHaveLength(1);
    expect(screen.getByTestId('phrase-message').textContent).toContain(s.spoken[0]?.text ?? '?');
    expect(s.scanner.getIndex()).toBe(0);
  });

  it('click speaks that phrase', async () => {
    const s = setup();
    await userEvent.click(screen.getByRole('button', { name: /Thank you/ }));
    expect(s.spoken.map((x) => x.text)).toEqual(['Thank you']);
  });

  it('Enter on a focused phrase speaks it', async () => {
    const s = setup();
    screen.getByRole('button', { name: /I love you/ }).focus();
    await userEvent.keyboard('{Enter}');
    expect(s.spoken.map((x) => x.text)).toEqual(['I love you']);
  });

  it('pause and resume scanning', async () => {
    const s = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Pause scanning' }));
    act(() => {
      s.scanner.tick(0);
      s.scanner.tick(5000);
    });
    expect(s.scanner.getIndex()).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Resume scanning' }));
    expect(screen.getByRole('button', { name: 'Pause scanning' })).toBeTruthy();
  });

  it('hides the voice notice once a matching voice appears after voiceschanged', () => {
    const speech = createFakeSpeechAdapter();
    setup({ speech });
    expect(screen.getByText(/No voice for this language/)).toBeTruthy();
    speech.setVoices([{ voiceURI: 'en', name: 'English', lang: 'en-US', default: true }]);
    act(() => speech.fireVoicesChanged());
    expect(screen.queryByText(/No voice for this language/)).toBeNull();
  });
  it('shows the voice notice when no voice exists', () => {
    setup({ hasVoice: false });
    expect(screen.getByText(/No voice for this language was found/)).toBeTruthy();
  });

  it('edits phrases and shows them on the board', async () => {
    const s = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Edit phrases' }));
    const field = screen.getByLabelText('Phrase 1 (English)');
    await userEvent.clear(field);
    await userEvent.type(field, 'I am freezing');
    await userEvent.click(screen.getByRole('button', { name: 'Save phrases' }));
    expect(useAppStore.getState().phrases[0]?.en).toBe('I am freezing');
    expect(screen.getByRole('button', { name: /I am freezing/ })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit phrases' }));
    expect(s.spoken).toHaveLength(0);
  });

  it('keeps the form open and names the empty field', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Edit phrases' }));
    await userEvent.clear(screen.getByLabelText('Phrase 2 (Română)'));
    await userEvent.click(screen.getByRole('button', { name: 'Save phrases' }));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Phrase 2 (Română)');
    expect(screen.getByLabelText('Phrase 2 (Română)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('button', { name: 'Save phrases' })).toBeTruthy();
    expect(useAppStore.getState().phrases[1]?.ro).toBe(DEFAULT_PHRASES[1]?.ro);
  });

  it('restores the default phrases only after confirming', async () => {
    act(() => {
      useAppStore.getState().setPhrase(0, { en: 'Custom', ro: 'Personalizat' });
    });
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Edit phrases' }));
    await userEvent.click(screen.getByRole('button', { name: 'Restore defaults' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Keep my phrases' }));
    expect(useAppStore.getState().phrases[0]?.en).toBe('Custom');
    await userEvent.click(screen.getByRole('button', { name: 'Restore defaults' }));
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(useAppStore.getState().phrases[0]?.en).toBe(DEFAULT_PHRASES[0]?.en);
    expect(screen.getByRole('button', { name: /I'm in pain/ })).toBeTruthy();
  });
});
