import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeakOptions, SpeechAdapter, VoiceInfo } from '@/output/speech';
import { CalibrationContext } from './calibration-context';
import en from '@/i18n/en.json';
import ro from '@/i18n/ro.json';
import { clampSetting, SettingsPanel, type KnockPanelState } from './SettingsPanel';
import { DEFAULT_PHRASES, DEFAULT_SETTINGS } from './storage-adapter';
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

const VOICES: VoiceInfo[] = [
  { voiceURI: 'en-1', name: 'Alice', lang: 'en-US', default: true },
  { voiceURI: 'en-2', name: 'Bob', lang: 'en-GB', default: false },
  { voiceURI: 'ro-1', name: 'Ioana', lang: 'ro-RO', default: false },
];

interface FakeSpeech extends SpeechAdapter {
  spoken: { text: string; options: SpeakOptions }[];
}

function fakeSpeech(voices: VoiceInfo[] = VOICES, supported = true): FakeSpeech {
  const spoken: FakeSpeech['spoken'] = [];
  const prefix = (l: string) => l.toLowerCase().split('-')[0];
  const voicesFor = (lang: string) =>
    supported ? voices.filter((v) => prefix(v.lang) === prefix(lang)) : [];
  return {
    spoken,
    speak: (text, options) => {
      spoken.push({ text, options });
      return { spoken: true, usedDefaultVoice: false };
    },
    cancel: () => undefined,
    isSupported: () => supported,
    voicesFor,
    hasVoiceFor: (lang) => voicesFor(lang).length > 0,
    subscribeVoicesChanged: () => () => undefined,
  };
}

function Harness({ speech }: { speech: SpeechAdapter }) {
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  return (
    <div>
      <button type="button" ref={openerRef} onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <SettingsPanel
          speech={speech}
          returnFocusRef={openerRef}
          onClose={() => setOpen(false)}
          onTestAlarm={() => undefined}
        />
      )}
    </div>
  );
}

const settings = () => useAppStore.getState().settings;

beforeEach(() => {
  act(() => {
    useAppStore.setState({ settings: { ...DEFAULT_SETTINGS } });
  });
});

describe('SettingsPanel focus', () => {
  it('moves focus into the panel on open and back to the opener on close', async () => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech()} />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await user.click(opener);
    const panel = screen.getByRole('region', { name: 'Settings' });
    expect(panel.contains(document.activeElement)).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Close settings' }));
    expect(screen.queryByRole('region', { name: 'Settings' })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('asks for confirmation before reset, focusing Keep, and keeps phrases', async () => {
    const user = userEvent.setup();
    act(() => useAppStore.getState().updateSettings({ largeText: true, rate: 1.5 }));
    act(() => useAppStore.getState().setPhrase(0, { en: 'Custom', ro: 'Personalizat' }));
    render(<Harness speech={fakeSpeech()} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));

    await user.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep my settings' }));
    expect(settings().largeText).toBe(true);

    await user.keyboard('{Escape}');
    expect(settings().largeText).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reset to defaults' }));

    await user.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    await user.click(screen.getByRole('button', { name: 'Reset settings' }));
    expect(settings()).toEqual(DEFAULT_SETTINGS);
    expect(useAppStore.getState().phrases[0]).toEqual({ en: 'Custom', ro: 'Personalizat' });
    expect(useAppStore.getState().phrases).toHaveLength(DEFAULT_PHRASES.length);
  });
});

describe('SettingsPanel value clamping', () => {
  it('clampSetting limits to range and replaces non-finite input', () => {
    expect(clampSetting(99, 1, 5, 2)).toBe(5);
    expect(clampSetting(-1, 1, 5, 2)).toBe(1);
    expect(clampSetting(Number.NaN, 1, 5, 2)).toBe(2);
  });

  it.each([
    ['Long hold time for Help (ms, 1500 to 10000)', '99999', 'longHoldMs', 10000],
    ['Long hold time for Help (ms, 1500 to 10000)', '10', 'longHoldMs', 1500],
    ['Yes/No settle window (ms, 500 to 10000)', '5', 'settleMs', 500],
    ['Speech rate (0.5 to 2.0)', '9', 'rate', 2],
    ['Speech rate (0.5 to 2.0)', '0.1', 'rate', 0.5],
    ['Phrase scan interval (seconds, 0.5 to 10)', '60', 'scanIntervalMs', 10000],
    ['Phrase scan interval (seconds, 0.5 to 10)', '0.1', 'scanIntervalMs', 500],
    ['Phrase scan interval (seconds, 0.5 to 10)', '3.5', 'scanIntervalMs', 3500],
  ] as const)('%s: typing %s stores %s = %s', async (label, typed, key, expected) => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech()} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const input = screen.getByLabelText(label) as HTMLInputElement;
    await user.clear(input);
    await user.type(input, typed);
    await user.tab();
    expect(settings()[key]).toBe(expected);
    expect(input.value).toBe(String(key === 'scanIntervalMs' ? expected / 1000 : expected));
  });

  it('does not clamp while typing, only on commit', async () => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech()} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const input = screen.getByLabelText('Long hold time for Help (ms, 1500 to 10000)');
    await user.clear(input);
    await user.type(input, '2');
    expect(settings().longHoldMs).toBe(DEFAULT_SETTINGS.longHoldMs);
    await user.type(input, '500{Enter}');
    expect(settings().longHoldMs).toBe(2500);
  });
});

describe('SettingsPanel voices', () => {
  it('lists only voices for the speech language and selects the first on language change', async () => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech()} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const voice = screen.getByLabelText('Voice');
    const names = () => Array.from(voice.querySelectorAll('option')).map((o) => o.textContent);
    expect(names()).toEqual(['Browser default voice', 'Alice (en-US)', 'Bob (en-GB)']);

    await user.selectOptions(screen.getByLabelText('Speech language'), 'ro-RO');
    expect(names()).toEqual(['Browser default voice', 'Ioana (ro-RO)']);
    expect(settings().speechLanguage).toBe('ro-RO');
    expect(settings().voiceURI).toBe('ro-1');

    await user.selectOptions(screen.getByLabelText('Speech language'), 'en');
    expect(settings().voiceURI).toBe('en-1');
    await user.selectOptions(voice, 'en-2');
    expect(settings().voiceURI).toBe('en-2');
  });

  it('speaks a sample sentence in the chosen language with the chosen voice and rate', async () => {
    const user = userEvent.setup();
    const speech = fakeSpeech();
    act(() =>
      useAppStore
        .getState()
        .updateSettings({ speechLanguage: 'ro-RO', voiceURI: 'ro-1', rate: 1.5 }),
    );
    render(<Harness speech={speech} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Test voice' }));
    expect(speech.spoken).toHaveLength(1);
    expect(speech.spoken[0]?.options).toMatchObject({ lang: 'ro-RO', voiceURI: 'ro-1', rate: 1.5 });
    expect(speech.spoken[0]?.text).toContain('Bate de două ori');
  });

  it('shows the Voice_Notice when no voice matches the language', async () => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech(VOICES.filter((v) => v.lang.startsWith('en')))} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.queryByText(/No voice for this language/)).toBeNull();
    await user.selectOptions(screen.getByLabelText('Speech language'), 'ro-RO');
    expect(screen.getByText(/No voice for this language/)).toBeTruthy();
    expect(settings().voiceURI).toBeNull();
  });

  it('shows the no-speech notice and disables Test voice when speech is unsupported', async () => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech([], false)} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByText(/Speech is not available in this browser/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Test voice' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.queryByText(/No voice for this language/)).toBeNull();
  });
});

describe('SettingsPanel options', () => {
  it('updates theme, UI language and toggles, and shows Romanian text', async () => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech()} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.selectOptions(screen.getByLabelText('Theme'), 'daylight');
    await user.click(screen.getByLabelText('Large text'));
    await user.click(screen.getByLabelText('Two-switch mode (keys J and K)'));
    await user.click(screen.getByLabelText('Sounder click'));
    await user.click(screen.getByLabelText('Vibration'));
    expect(settings()).toMatchObject({
      theme: 'daylight',
      largeText: true,
      twoSwitchMode: true,
      sounderOn: false,
      vibrationOn: false,
    });
    await user.selectOptions(screen.getByLabelText('Interface language'), 'ro');
    expect(screen.getByRole('button', { name: 'Testează vocea' })).toBeTruthy();
    expect(screen.getByLabelText('Volumul alarmei')).toBeTruthy();
  });
});

describe('SettingsPanel speed control', () => {
  const SPEED_LABEL = 'Dot length (ms)';
  const openPanel = async () => {
    const user = userEvent.setup();
    render(<Harness speech={fakeSpeech()} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    return user;
  };

  it('shows the current value and the matching preset text', async () => {
    act(() => useAppStore.getState().updateSettings({ typingSpeedMs: 250 }));
    await openPanel();
    expect((screen.getByLabelText(SPEED_LABEL) as HTMLInputElement).value).toBe('250');
    expect(screen.getByText('250 ms')).toBeTruthy();
    expect(screen.getByText('Current preset: Slow (250 ms)')).toBeTruthy();
  });

  it.each([
    ['Fast (100 ms)', 100],
    ['Normal (150 ms)', 150],
    ['Slow (250 ms)', 250],
    ['Very slow (400 ms)', 400],
  ] as const)('the %s preset sets typingSpeedMs to %s', async (name, ms) => {
    // Start from a custom value so every preset is a real change.
    act(() => useAppStore.getState().updateSettings({ typingSpeedMs: 123 }));
    const user = await openPanel();
    await user.click(screen.getByRole('button', { name }));
    expect(settings().typingSpeedMs).toBe(ms);
    expect((screen.getByLabelText(SPEED_LABEL) as HTMLInputElement).value).toBe(String(ms));
    expect(screen.getByText(`Current preset: ${name}`)).toBeTruthy();
  });

  it('shows no preset text for a custom value', async () => {
    const user = await openPanel();
    const input = screen.getByLabelText(SPEED_LABEL);
    await user.clear(input);
    await user.type(input, '123{Enter}');
    expect(settings().typingSpeedMs).toBe(123);
    expect(screen.getByText('123 ms')).toBeTruthy();
    expect(screen.queryByText(/Current preset/)).toBeNull();
  });

  it.each([
    ['1000', 600],
    ['10', 60],
  ] as const)('clamps a typed %s to %s', async (typed, expected) => {
    const user = await openPanel();
    const input = screen.getByLabelText(SPEED_LABEL) as HTMLInputElement;
    await user.clear(input);
    await user.type(input, typed);
    await user.tab();
    expect(settings().typingSpeedMs).toBe(expected);
    expect(input.value).toBe(String(expected));
  });
});

describe('SettingsPanel Calibrate_Button (speak-fixes R1.13, R1.24)', () => {
  it('requests calibration passing itself as the focus-return target', async () => {
    const user = userEvent.setup();
    const request = vi.fn();
    render(
      <CalibrationContext.Provider value={request}>
        <Harness speech={fakeSpeech()} />
      </CalibrationContext.Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const button = screen.getByRole('button', { name: 'Calibrate my speed' });
    await user.click(button);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(button);
  });
});

describe('SettingsPanel knock controls (knock-input R1, R4, R5, R6)', () => {
  const KNOCK_ON = { knockEnabled: true } as const;
  const state = (over: Partial<KnockPanelState> = {}): KnockPanelState => ({
    status: 'listening',
    level: 0.42,
    threshold: 0.3,
    count: 3,
    needsGesture: false,
    ...over,
  });
  const renderPanel = (knock?: KnockPanelState) =>
    render(
      <SettingsPanel
        speech={fakeSpeech()}
        returnFocusRef={{ current: null }}
        onClose={() => undefined}
        onTestAlarm={() => undefined}
        knock={knock}
      />,
    );

  it('the toggle only updates knockEnabled', async () => {
    const user = userEvent.setup();
    renderPanel();
    const toggle = screen.getByRole('checkbox', { name: 'Knock input (microphone)' });
    expect(settings().knockEnabled).toBe(false);
    await user.click(toggle);
    expect(settings().knockEnabled).toBe(true);
    await user.click(toggle);
    expect(settings().knockEnabled).toBe(false);
  });

  it.each([
    ['denied', 'knock.error.denied'],
    ['not-found', 'knock.error.notFound'],
    ['unsupported', 'knock.error.unsupported'],
    ['ended', 'knock.error.ended'],
  ] as const)('shows the message for error reason %s', (reason, key) => {
    act(() => useAppStore.getState().updateSettings(KNOCK_ON));
    renderPanel(state({ status: 'error', reason }));
    expect(screen.getByText(en[key])).toBeTruthy();
  });

  it('shows needs-gesture only while the flag is true', () => {
    act(() => useAppStore.getState().updateSettings(KNOCK_ON));
    const { rerender } = renderPanel(state({ needsGesture: true }));
    expect(screen.getByText(en['knock.needsGesture'])).toBeTruthy();
    rerender(
      <SettingsPanel
        speech={fakeSpeech()}
        returnFocusRef={{ current: null }}
        onClose={() => undefined}
        onTestAlarm={() => undefined}
        knock={state({ needsGesture: false })}
      />,
    );
    expect(screen.queryByText(en['knock.needsGesture'])).toBeNull();
  });

  it('shows meter with text value and counter only while on; privacy line always', () => {
    renderPanel(state());
    expect(screen.getByText(en['knock.privacy'])).toBeTruthy();
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByText('Knocks heard: 3')).toBeNull();
    act(() => useAppStore.getState().updateSettings(KNOCK_ON));
    expect(screen.getByRole('meter')).toBeTruthy();
    expect(screen.getByText('Level 0.42, threshold 0.30')).toBeTruthy();
    expect(screen.getByText('Knocks heard: 3')).toBeTruthy();
  });

  it('sensitivity defaults to Medium and updates knockSensitivity', async () => {
    const user = userEvent.setup();
    renderPanel();
    const select = screen.getByLabelText('Knock sensitivity') as HTMLSelectElement;
    expect(select.value).toBe('medium');
    expect(settings().knockSensitivity).toBe('medium');
    await user.selectOptions(select, 'high');
    expect(settings().knockSensitivity).toBe('high');
    await user.selectOptions(select, 'low');
    expect(settings().knockSensitivity).toBe('low');
  });

  it('announces status changes in a polite live region', () => {
    act(() => useAppStore.getState().updateSettings(KNOCK_ON));
    const { container, rerender } = renderPanel(state({ status: 'starting' }));
    const region = container.querySelector('.settings-knock-status') as HTMLElement;
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.textContent).toContain(en['knock.status.starting']);
    rerender(
      <SettingsPanel
        speech={fakeSpeech()}
        returnFocusRef={{ current: null }}
        onClose={() => undefined}
        onTestAlarm={() => undefined}
        knock={state({ status: 'listening' })}
      />,
    );
    expect(region.textContent).toContain(en['knock.status.listening']);
  });

  it('every knock.* key exists in both languages', () => {
    const enKeys = Object.keys(en).filter((k) => k.startsWith('knock.'));
    const roKeys = Object.keys(ro).filter((k) => k.startsWith('knock.'));
    expect(enKeys.length).toBeGreaterThan(0);
    expect(roKeys.sort()).toEqual(enKeys.sort());
    for (const k of enKeys) {
      expect((en as Record<string, string>)[k]).toBeTruthy();
      expect((ro as Record<string, string>)[k]).toBeTruthy();
    }
  });
});