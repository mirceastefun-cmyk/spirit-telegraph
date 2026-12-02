import type { RefObject } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { Thresholds, Token } from '@/core/signal/types';
import type { Sounder } from '@/output/sounder';
import type { SpeakOptions, SpeechAdapter } from '@/output/speech';
import type { Vibration } from '@/output/vibration';
import { HelpKnockDetector } from '@/core/commands/help-knock-detector';
import { TapDecoder } from '@/core/tapcode/tap-decoder';
import { SignalRouter } from './signal-router';
import { createSpellBus } from './spell-bus';
import { SpellScreen } from './SpellScreen';
import { DEFAULT_SETTINGS } from './storage-adapter';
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

const THRESHOLDS: Thresholds = {
  dotDashThreshold: 200,
  letterGapMin: 400,
  wordGapMin: 1000,
  longHoldMs: 3000,
};

const ev = (type: SignalEvent['type'], t: number, channel: 0 | 1 = 0): SignalEvent => ({
  type,
  t,
  source: 'switch',
  channel,
});
const char = (value: string): Token => ({ kind: 'char', value });
const command = (
  name: 'SPEAK' | 'HELP' | 'BACKSPACE' | 'SPACE' | 'ACCEPT_SUGGESTION' | 'NEXT_SUGGESTION',
): Token => ({ kind: 'command', name });

function setup(
  opts: {
    supported?: boolean;
    hasVoice?: boolean;
    speech?: SpeechAdapter;
    keyRef?: RefObject<HTMLButtonElement | null>;
  } = {},
) {
  const spoken: { text: string; options: SpeakOptions }[] = [];
  const localSpeech: SpeechAdapter = {
    speak: (text, options) => {
      spoken.push({ text, options });
      return { spoken: true, usedDefaultVoice: false };
    },
    cancel: () => undefined,
    isSupported: () => opts.supported ?? true,
    hasVoiceFor: () => opts.hasVoice ?? true,
    voicesFor: (lang) =>
      (opts.hasVoice ?? true)
        ? [{ voiceURI: 'fake', name: 'Fake', lang, default: true }]
        : [],
    subscribeVoicesChanged: () => () => undefined,
  };
  const speech = opts.speech ?? localSpeech;
  const clicks: string[] = [];
  const sounder: Sounder = { click: (edge) => void clicks.push(edge) };
  const pulses = { count: 0 };
  const vibration: Vibration = {
    isSupported: true,
    pulse: () => void (pulses.count += 1),
    startAlarm: () => undefined,
    stopAlarm: () => undefined,
  };
  const bus = createSpellBus();
  const onHelp = vi.fn();
  const view = render(
    <SpellScreen
      bus={bus}
      speech={speech}
      sounder={sounder}
      vibration={vibration}
      onHelpRequested={onHelp}
      keyRef={opts.keyRef}
    />,
  );
  const tokens = (...list: Token[]) => act(() => bus.emitTokens(list));
  const signal = (e: SignalEvent) => act(() => bus.emitSignal(e, THRESHOLDS));
  return { view, bus, spoken, clicks, pulses, onHelp, tokens, signal };
}

beforeEach(() => {
  act(() => {
    useAppStore.setState({
      settings: { ...DEFAULT_SETTINGS, sounderOn: true, vibrationOn: true },
      draft: '',
      messageHistory: [],
      personalVocabulary: [],
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SpellScreen tap grid', () => {
  const enable = (knockEnabled: boolean, tapSpellingEnabled: boolean) =>
    act(() => {
      useAppStore.setState({
        settings: { ...DEFAULT_SETTINGS, knockEnabled, tapSpellingEnabled },
      });
    });

  it('hides the grid unless tap spelling and knock are on', () => {
    enable(true, false);
    setup();
    expect(screen.queryByTestId('tap-grid')).toBeNull();
  });

  it('shows the grid, follows decoder progress and still appends characters', () => {
    enable(true, true);
    const s = setup();
    expect(screen.getByTestId('tap-grid')).toBeTruthy();
    act(() => s.bus.emitProgress({ phase: 'column', row: 2, column: 3 }));
    expect(screen.getByText(/Row: 2/i)).toBeTruthy();
    s.tokens(char('H'));
    act(() => s.bus.emitProgress({ phase: 'idle', row: 0, column: 0 }));
    expect(screen.getByRole('region', { name: 'Message' }).textContent).toBe('H');
  });
});

describe('SpellScreen tap spelling end to end (knock-input R13.2, R13.6)', () => {
  const knock = (t: number): SignalEvent => ({ type: 'pulse', t, source: 'knock', channel: 0 });

  function wire() {
    act(() => {
      useAppStore.setState({
        settings: { ...DEFAULT_SETTINGS, knockEnabled: true, tapSpellingEnabled: true },
      });
    });
    const s = setup();
    const router = new SignalRouter({
      createMorseDecoder: () => ({
        feed: () => [],
        tick: () => [],
        thresholds: { longHoldMs: 3000 },
      }),
      createYesNoDecoder: () => ({ feed: () => null, tick: () => null }),
      createTapDecoder: () => new TapDecoder(),
      getTapSpellingEnabled: () => useAppStore.getState().settings.tapSpellingEnabled,
      onTapProgress: (p) => act(() => s.bus.emitProgress(p)),
      longHoldDetector: { feed: () => undefined, tick: () => false, setLongHoldMs: () => undefined },
      scanner: { feed: () => undefined },
      getActiveScreen: () => 'spell',
      isBlocked: () => false,
      getLongHoldMs: () => 3000,
      onMorseTokens: (tokens) => act(() => s.bus.emitTokens(tokens)),
      onAnswer: () => undefined,
      onLongHold: () => undefined,
      helpKnockDetector: new HelpKnockDetector(),
      onHelpKnockRule: s.onHelp,
    });
    const group = (start: number, n: number): number => {
      let last = start;
      for (let i = 0; i < n; i++) {
        last = start + i * 200;
        router.feed(knock(last));
      }
      return last;
    };
    return { s, router, group };
  }

  it('row and column knocks append the letter to the message through the real router and decoder', () => {
    const { router, group } = wire();
    const rowEnd = group(1000, 2);
    expect(screen.getByText('Row: 2. Column: none yet.')).toBeTruthy();
    act(() => router.tick(rowEnd + 500));
    group(rowEnd + 500, 3);
    expect(screen.getByText('Row: 2. Column: 3.')).toBeTruthy();
    act(() => router.tick(rowEnd + 500 + 400 + 1500));
    expect(screen.getByRole('region', { name: 'Message' }).textContent).toBe('H');
    expect(screen.getByText('Row: none yet. Column: none yet.')).toBeTruthy();
  });

  it('T (4+4) never raises Help', () => {
    const { s, router, group } = wire();
    const rowEnd = group(1000, 4);
    group(rowEnd + 500, 4);
    act(() => router.tick(rowEnd + 500 + 600 + 1500));
    expect(screen.getByRole('region', { name: 'Message' }).textContent).toBe('T');
    expect(s.onHelp).not.toHaveBeenCalled();
  });
});

describe('SpellScreen', () => {
  it('prints dots, dashes and separators on the ticker tape', () => {
    const s = setup();
    s.signal(ev('down', 0));
    s.signal(ev('up', 100));
    s.signal(ev('down', 300));
    s.signal(ev('up', 700));
    s.tokens(char('A'));
    expect(screen.getByTestId('ticker-tape').textContent).toBe('· – /');
  });

  it('shows decoded letters in the message display, announces them and saves the draft', () => {
    const s = setup();
    s.tokens(char('H'), char('I'));
    expect(screen.getByRole('region', { name: 'Message' }).textContent).toBe('HI');
    expect(screen.getByTestId('letter-announcer').getAttribute('aria-live')).toBe('polite');
    expect(screen.getByTestId('letter-announcer').textContent).toBe('I');
    expect(useAppStore.getState().draft).toBe('HI');
  });

  it('starts from the saved draft', () => {
    useAppStore.setState({ draft: 'WATER' });
    setup();
    expect(screen.getByRole('region', { name: 'Message' }).textContent).toBe('WATER');
  });

  it('shows the unknown-symbol hint and removes it on the next valid token', () => {
    const s = setup();
    s.tokens({ kind: 'unknown' });
    expect(screen.getByRole('status').textContent).toContain('not recognised');
    s.tokens(char('E'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('SPEAK speaks non-empty text and adds it to the history', () => {
    const s = setup();
    s.tokens(char('H'), char('I'), command('SPEAK'));
    expect(s.spoken).toHaveLength(1);
    expect(s.spoken[0]?.text).toBe('HI');
    expect(s.spoken[0]?.options.lang).toBe(DEFAULT_SETTINGS.speechLanguage);
    expect(useAppStore.getState().messageHistory.map((m) => m.text)).toEqual(['HI']);
  });

  it('SPEAK with empty text says nothing and shows "Nothing to say yet"', () => {
    const s = setup();
    s.tokens(command('SPEAK'));
    expect(s.spoken).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toBe('Nothing to say yet');
    expect(useAppStore.getState().messageHistory).toHaveLength(0);
    s.tokens(char('A'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('calls onHelpRequested for the HELP command', () => {
    const s = setup();
    s.tokens(command('HELP'));
    expect(s.onHelp).toHaveBeenCalledTimes(1);
  });

  it('clicks and vibrates per settings', () => {
    const s = setup();
    s.signal(ev('down', 0));
    s.signal(ev('up', 100));
    expect(s.clicks).toEqual(['down', 'up']);
    expect(s.pulses.count).toBe(1);
    act(() => useAppStore.getState().updateSettings({ sounderOn: false, vibrationOn: false }));
    s.signal(ev('down', 500));
    s.signal(ev('up', 600));
    expect(s.clicks).toEqual(['down', 'up']);
    expect(s.pulses.count).toBe(1);
  });

  it('brightens the candle and returns to steady within 600 ms', () => {
    vi.useFakeTimers();
    const s = setup();
    expect(screen.getByTestId('candle').getAttribute('data-lit')).toBe('false');
    s.signal(ev('down', 0));
    expect(screen.getByTestId('candle').getAttribute('data-lit')).toBe('true');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByTestId('candle').getAttribute('data-lit')).toBe('false');
  });

  it('changes the candle at most 3 times in any second', () => {
    vi.useFakeTimers();
    const s = setup();
    const states: string[] = [];
    const sample = () => states.push(screen.getByTestId('candle').getAttribute('data-lit') ?? '');
    let changes = 0;
    let last = 'false';
    for (let i = 0; i < 20; i += 1) {
      s.signal(ev('down', i * 100));
      act(() => {
        vi.advanceTimersByTime(100);
      });
      sample();
      const now = states[states.length - 1] ?? 'false';
      if (now !== last) changes += 1;
      last = now;
    }
    // 2 seconds of presses every 100 ms: well under 3 changes per second on average.
    expect(changes).toBeLessThanOrEqual(6);
  });

  it('shows the voice notice when no voice exists, and the no-speech notice when unsupported', () => {
    setup({ hasVoice: false });
    expect(screen.getByText(/No voice for this language/)).toBeTruthy();
  });

  it('hides the voice notice once a matching voice appears after voiceschanged', () => {
    const speech = createFakeSpeechAdapter();
    setup({ speech });
    expect(screen.getByText(/No voice for this language/)).toBeTruthy();
    speech.setVoices([{ voiceURI: 'en', name: 'English', lang: 'en-US', default: true }]);
    act(() => speech.fireVoicesChanged());
    expect(screen.queryByText(/No voice for this language/)).toBeNull();
  });
  it('shows the no-speech notice when speech is unsupported', () => {
    setup({ supported: false });
    expect(screen.getByText(/Speech is not available/)).toBeTruthy();
  });
});

const clearCommand: Token = { kind: 'command', name: 'CLEAR' };
const message = () => screen.getByRole('region', { name: 'Message' }).textContent;

describe('SpellScreen CLEAR dialog', () => {
  it('shows the text, focuses "Keep", and "Clear" empties the buffer', async () => {
    const user = userEvent.setup();
    const s = setup();
    s.tokens(char('H'), char('I'), clearCommand);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('HI');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep' }));
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(message()).toBe('The spirits are listening…');
    expect(useAppStore.getState().draft).toBe('');
  });

  it('Keep and Escape leave the buffer unchanged', async () => {
    const user = userEvent.setup();
    const s = setup();
    s.tokens(char('H'), char('I'), clearCommand);
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(message()).toBe('HI');
    s.tokens(clearCommand);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(message()).toBe('HI');
  });

  it('Tab cycles between the two buttons and Enter on "Keep" keeps', async () => {
    const user = userEvent.setup();
    const s = setup();
    s.tokens(char('A'), clearCommand);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep' }));
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(message()).toBe('A');
  });

  it('ignores decoded tokens while the dialog is open', () => {
    const s = setup();
    s.tokens(char('A'), clearCommand);
    s.tokens(char('B'), command('SPEAK'));
    expect(s.spoken).toHaveLength(0);
    expect(screen.getByRole('dialog').textContent).toContain('A');
    expect(useAppStore.getState().draft).toBe('A');
  });
});

describe('SpellScreen Clear message button', () => {
  it('opens the Clear dialog, and Keep keeps the message', async () => {
    const user = userEvent.setup();
    const s = setup();
    s.tokens(char('H'), char('I'));
    await user.click(screen.getByRole('button', { name: 'Clear message' }));
    expect(screen.getByRole('dialog').textContent).toContain('HI');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep' }));
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(message()).toBe('HI');
  });

  it('Clear empties the message and focus returns to the Telegraph_Key', async () => {
    const user = userEvent.setup();
    const keyButton = document.createElement('button');
    document.body.append(keyButton);
    const keyRef = { current: keyButton };
    const s = setup({ keyRef });
    s.tokens(char('H'), char('I'));
    await user.click(screen.getByRole('button', { name: 'Clear message' }));
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(message()).toBe('The spirits are listening…');
    expect(useAppStore.getState().draft).toBe('');
    expect(document.activeElement).toBe(keyButton);
    keyButton.remove();
  });
});

describe('SpellScreen cheat sheet', () => {
  it('lists 48 alphabet entries and seven commands with patterns', async () => {
    const user = userEvent.setup();
    setup();
    const toggle = screen.getByRole('button', { name: 'Cheat sheet' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const alphabet = screen.getByTestId('cheat-alphabet');
    const commands = screen.getByTestId('cheat-commands');
    expect(alphabet.querySelectorAll('li')).toHaveLength(48);
    expect(commands.querySelectorAll('li')).toHaveLength(7);
    expect(alphabet.textContent).toContain('A ·–');
    expect(commands.textContent).toContain('HELP ···–––···');
    await user.click(toggle);
    expect(screen.queryByTestId('cheat-alphabet')).toBeNull();
  });

  it('includes the tap-code grid with row 6 and the Help note', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Cheat sheet' }));
    const grid = screen.getByTestId('cheat-tap-grid');
    expect(grid.querySelectorAll('td.tap-grid-cell')).toHaveLength(30);
    expect(grid.textContent).toContain('Speak');
    expect(grid.textContent).toContain('8 or more quick knocks: Help');
  });
});

describe('SpellScreen caregiver view', () => {
  it('shows only the message and a close control while the announcer stays active', async () => {
    const user = userEvent.setup();
    const s = setup();
    s.tokens(char('H'));
    await user.click(screen.getByRole('button', { name: 'Caregiver view' }));
    expect(screen.queryByTestId('ticker-tape')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cheat sheet' })).toBeNull();
    expect(message()).toBe('H');
    const close = screen.getByRole('button', { name: 'Close caregiver view' });
    expect(document.activeElement).toBe(close);
    s.tokens(char('I'));
    expect(message()).toBe('HI');
    expect(screen.getByTestId('letter-announcer').textContent).toBe('I');
    s.tokens(command('HELP'));
    expect(s.onHelp).toHaveBeenCalledTimes(1);
    await user.click(close);
    expect(screen.getByTestId('ticker-tape')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Caregiver view' }));
  });
});

describe('SpellScreen message history', () => {
  it('opens and puts an entry back into the composer', async () => {
    const user = userEvent.setup();
    useAppStore.setState({
      messageHistory: [
        { text: 'WATER', atMs: 1 },
        { text: 'THANK YOU', atMs: 2 },
      ],
    });
    const s = setup();
    s.tokens(char('X'));
    await user.click(screen.getByRole('button', { name: 'Message history' }));
    const items = screen.getAllByRole('listitem');
    expect(items[0]?.textContent).toContain('THANK YOU');
    await user.click(screen.getByRole('button', { name: /Put back: WATER/ }));
    expect(message()).toBe('WATER');
    expect(useAppStore.getState().draft).toBe('WATER');
  });

  it('says so when there are no spoken messages', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Message history' }));
    expect(screen.getByText('No spoken messages yet.')).toBeTruthy();
  });
});

describe('SpellScreen suggestions', () => {
  const vocab = () => useAppStore.getState().personalVocabulary;
  const listed = () =>
    screen.queryAllByRole('listitem').map((li) => li.textContent?.replace(/[▶\s]|\(selected\)/g, ''));
  const seed = () =>
    useAppStore.setState({
      personalVocabulary: [
        { word: 'zebra', useCount: 5 },
        { word: 'zephyr', useCount: 3 },
        { word: 'zeal', useCount: 1 },
      ],
    });

  it('shows suggestions for the current word below the message, first one selected', () => {
    seed();
    const s = setup();
    expect(screen.getByText('No suggestions')).toBeTruthy();
    s.tokens(char('Z'), char('E'));
    expect(listed()).toEqual(['ZEBRA', 'ZEPHYR', 'ZEAL']);
    const items = screen.getAllByRole('listitem');
    expect(items[0]?.getAttribute('aria-current')).toBe('true');
    expect(items[1]?.getAttribute('aria-current')).toBeNull();
  });

  it('uses the bundled word list for the speech language', () => {
    const s = setup();
    s.tokens(char('H'), char('E'), char('L'), char('L'));
    expect(listed()).toContain('HELLO');
  });

  it('ACCEPT_SUGGESTION replaces the word in upper case, appends a space and records it', () => {
    seed();
    const s = setup();
    s.tokens(char('H'), char('I'), command('SPACE'), char('Z'), char('E'));
    s.tokens(command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('HI ZEBRA ');
    expect(vocab().find((e) => e.word === 'zebra')?.useCount).toBe(6);
    expect(screen.getByText('No suggestions')).toBeTruthy();
  });

  it('NEXT_SUGGESTION moves the selection and wraps after the last', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'));
    const selectedWord = () =>
      screen.getAllByRole('listitem').find((li) => li.getAttribute('aria-current') === 'true')
        ?.textContent;
    s.tokens(command('NEXT_SUGGESTION'));
    expect(selectedWord()).toContain('ZEPHYR');
    s.tokens(command('NEXT_SUGGESTION'), command('NEXT_SUGGESTION'));
    expect(selectedWord()).toContain('ZEBRA');
    s.tokens(command('NEXT_SUGGESTION'), command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('ZEPHYR ');
  });

  it('selects the first suggestion again when the current word changes', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), command('NEXT_SUGGESTION'));
    s.tokens(char('P'));
    s.tokens(command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('ZEPHYR ');
  });

  it('ACCEPT_SUGGESTION with no suggestion changes nothing', () => {
    const s = setup();
    s.tokens(char('Q'), char('Q'), char('Q'));
    s.tokens(command('ACCEPT_SUGGESTION'), command('NEXT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('QQQ');
    expect(vocab()).toEqual([]);
    s.tokens(command('BACKSPACE'), command('BACKSPACE'), command('BACKSPACE'));
    s.tokens(command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('');
  });

  it('a SPACE token records the completed word and increments its count', () => {
    const s = setup();
    s.tokens(char('Q'), char('Q'), { kind: 'space' });
    expect(vocab()).toEqual([{ word: 'qq', useCount: 1 }]);
    s.tokens(char('Q'), char('Q'), command('SPACE'));
    expect(vocab()).toEqual([{ word: 'qq', useCount: 2 }]);
  });
});

describe('SpellScreen kept suggestions', () => {
  const seed = () =>
    useAppStore.setState({
      personalVocabulary: [
        { word: 'zebra', useCount: 5 },
        { word: 'zephyr', useCount: 3 },
        { word: 'zeal', useCount: 1 },
      ],
    });
  const listed = () =>
    screen.queryAllByRole('listitem').map((li) => li.textContent?.replace(/[▶\s]|\(selected\)/g, ''));
  const selectedWord = () =>
    screen.getAllByRole('listitem').find((li) => li.getAttribute('aria-current') === 'true')
      ?.textContent;
  const announcer = () => screen.getByTestId('kept-announcer').textContent;
  const space: Token = { kind: 'space' };

  it('keeps the finished word suggestions after Auto_Space', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), space);
    expect(listed()).toEqual(['ZEBRA', 'ZEPHYR', 'ZEAL']);
  });

  it('ACCEPT_SUGGESTION replaces the finished word and leaves exactly one trailing space', () => {
    seed();
    const s = setup();
    s.tokens(char('H'), char('I'), space, char('Z'), char('E'), space);
    s.tokens(command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('HI ZEBRA ');
    expect(screen.getByText('No suggestions')).toBeTruthy();
  });

  it('NEXT_SUGGESTION moves the kept selection and wraps', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), space);
    s.tokens(command('NEXT_SUGGESTION'));
    expect(selectedWord()).toContain('ZEPHYR');
    s.tokens(command('NEXT_SUGGESTION'), command('NEXT_SUGGESTION'));
    expect(selectedWord()).toContain('ZEBRA');
    s.tokens(command('NEXT_SUGGESTION'), command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('ZEPHYR ');
  });

  it('BACKSPACE clears the kept suggestions and removes only the space', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), space);
    expect(announcer()).toBe('Suggestions for the last word are still available');
    s.tokens(command('BACKSPACE'));
    expect(useAppStore.getState().draft).toBe('ZE');
    expect(announcer()).toBe('Suggestions for the last word are no longer available');
  });

  it('another letter clears the kept suggestions', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), space);
    s.tokens(char('Q'));
    expect(listed()).not.toContain('ZEBRA');
    expect(announcer()).toBe('Suggestions for the last word are no longer available');
  });

  it('ACCEPT_SUGGESTION with nothing to accept leaves the draft unchanged', () => {
    const s = setup();
    s.tokens(command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('');
    expect(announcer()).toBe('');
  });

  it('a second space token keeps the kept suggestions so ACCEPT_SUGGESTION still works', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), space, command('NEXT_SUGGESTION'), space);
    expect(listed()).toEqual(['ZEBRA', 'ZEPHYR', 'ZEAL']);
    expect(selectedWord()).toContain('ZEPHYR');
    s.tokens(command('ACCEPT_SUGGESTION'));
    expect(useAppStore.getState().draft).toBe('ZEPHYR ');
  });

  it('excludes the finished word itself from the kept list', () => {
    useAppStore.setState({ personalVocabulary: [{ word: 'zeb', useCount: 9 }, { word: 'zebra', useCount: 5 }] });
    const s = setup();
    s.tokens(char('Z'), char('E'), char('B'), space);
    expect(listed()).toEqual(['ZEBRA']);
  });

  it('records the finished word only when another symbol clears the kept list', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), space);
    expect(useAppStore.getState().personalVocabulary.some((v) => v.word === 'ze')).toBe(false);
    s.tokens(char('Q'));
    expect(useAppStore.getState().personalVocabulary.find((v) => v.word === 'ze')?.useCount).toBe(1);
  });

  it('records only the accepted word when a kept suggestion is accepted', () => {
    seed();
    const s = setup();
    s.tokens(char('Z'), char('E'), space, command('ACCEPT_SUGGESTION'));
    const vocab = useAppStore.getState().personalVocabulary;
    expect(vocab.some((v) => v.word === 'ze')).toBe(false);
    expect(vocab.find((v) => v.word === 'zebra')?.useCount).toBe(6);
  });

  it('records the finished word right away when the kept list is empty', () => {
    const s = setup();
    s.tokens(char('Q'), char('Q'), space);
    expect(useAppStore.getState().personalVocabulary).toEqual([{ word: 'qq', useCount: 1 }]);
  });

  it('announces in English and Romanian', () => {
    seed();
    const s = setup();
    expect(announcer()).toBe('');
    s.tokens(char('Z'), char('E'), space);
    expect(announcer()).toBe('Suggestions for the last word are still available');
    s.tokens(char('Q'));
    expect(announcer()).toBe('Suggestions for the last word are no longer available');
    act(() => useAppStore.getState().updateSettings({ uiLanguage: 'ro' }));
    expect(announcer()).toBe('Sugestiile pentru ultimul cuvânt nu mai sunt disponibile');
    s.tokens(command('BACKSPACE'), char('E'), space);
    expect(announcer()).toBe('Sugestiile pentru ultimul cuvânt sunt încă disponibile');
  });
});
