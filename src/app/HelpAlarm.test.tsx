import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAlarm, type Alarm } from '@/output/alarm';
import { FakeAudioContext, FakeScheduler } from '@/output/fake-audio';
import type { SpeakOptions, SpeechAdapter } from '@/output/speech';
import type { Vibration } from '@/output/vibration';
import { HelpAlarm } from './HelpAlarm';
import { DEFAULT_SETTINGS } from './storage-adapter';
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

function fakeSpeech() {
  const spoken: { text: string; options: SpeakOptions }[] = [];
  const speech: SpeechAdapter = {
    speak: (text, options) => {
      spoken.push({ text, options });
      return { spoken: true, usedDefaultVoice: false };
    },
    cancel: () => undefined,
    isSupported: () => true,
    hasVoiceFor: () => true,
    voicesFor: () => [],
    subscribeVoicesChanged: () => () => undefined,
  };
  return { speech, spoken };
}

function fakeVibration() {
  const calls: string[] = [];
  const vibration: Vibration = {
    isSupported: true,
    pulse: () => undefined,
    startAlarm: () => void calls.push('start'),
    stopAlarm: () => void calls.push('stop'),
  };
  return { vibration, calls };
}

function fakeAlarm() {
  const calls: string[] = [];
  const alarm: Alarm = {
    start: () => void calls.push('start'),
    stop: () => void calls.push('stop'),
    setVolume: () => undefined,
    retryIfBlocked: () => void calls.push('retry'),
    isActive: false,
    isBlocked: false,
  };
  return { alarm, calls };
}

let clock = 0;
const now = () => clock;
const advance = (ms: number) => {
  clock += ms;
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const spaceDown = (target: Element | Window = window) =>
  fireEvent.keyDown(target, { key: ' ', code: 'Space' });
const spaceUp = (target: Element | Window = window) =>
  fireEvent.keyUp(target, { key: ' ', code: 'Space' });

beforeEach(() => {
  vi.useFakeTimers();
  clock = 0;
  act(() => {
    useAppStore.setState({ settings: { ...DEFAULT_SETTINGS } });
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('HelpAlarm', () => {
  it('opens with the HELP NEEDED text, an assertive announcement, bell, vibration and one spoken phrase', () => {
    const { speech, spoken } = fakeSpeech();
    const { alarm, calls } = fakeAlarm();
    const { vibration, calls: vCalls } = fakeVibration();
    render(
      <HelpAlarm
        test={false}
        speech={speech}
        alarm={alarm}
        vibration={vibration}
        onClose={() => undefined}
        now={now}
      />,
    );
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'HELP NEEDED' })).toBeTruthy();
    const live = document.querySelector('[aria-live="assertive"]');
    expect(live?.textContent).toBe('Help needed');
    expect(calls).toEqual(['start']);
    expect(vCalls).toEqual(['start']);
    expect(spoken.map((s) => s.text)).toEqual(['Help needed']);
    expect(screen.queryByText('This is a test of the alarm.')).toBeNull();
  });

  it('shows a test label in the test variant', () => {
    const { speech } = fakeSpeech();
    const { alarm } = fakeAlarm();
    const { vibration } = fakeVibration();
    render(
      <HelpAlarm
        test
        speech={speech}
        alarm={alarm}
        vibration={vibration}
        onClose={() => undefined}
        now={now}
      />,
    );
    expect(screen.getByText('This is a test of the alarm.')).toBeTruthy();
  });

  it('ignores the opening press, short presses, and closes on a 2000 ms press', () => {
    const { speech } = fakeSpeech();
    const { alarm, calls } = fakeAlarm();
    const { vibration, calls: vCalls } = fakeVibration();
    const onClose = vi.fn();

    // The opening press began before the alarm mounted: only its `up` arrives here.
    render(
      <HelpAlarm
        test={false}
        speech={speech}
        alarm={alarm}
        vibration={vibration}
        onClose={onClose}
        now={now}
      />,
    );
    advance(5000);
    spaceUp();
    expect(onClose).not.toHaveBeenCalled();

    // A short press.
    spaceDown();
    advance(1999);
    spaceUp();
    expect(onClose).not.toHaveBeenCalled();

    // A press of exactly 2000 ms closes while still held.
    spaceDown();
    advance(1950);
    expect(onClose).not.toHaveBeenCalled();
    advance(50);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c !== 'retry')).toEqual(['start']);
    expect(vCalls).toEqual(['start']);
  });

  it('closes on release of a press of at least 2000 ms', () => {
    const { speech } = fakeSpeech();
    const { alarm } = fakeAlarm();
    const { vibration } = fakeVibration();
    const onClose = vi.fn();
    render(
      <HelpAlarm
        test={false}
        speech={speech}
        alarm={alarm}
        vibration={vibration}
        onClose={onClose}
        now={now}
      />,
    );
    spaceDown();
    clock += 2500; // no timer tick in between
    spaceUp();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes with the "I\'m here" button', () => {
    const { speech } = fakeSpeech();
    const { alarm } = fakeAlarm();
    const { vibration } = fakeVibration();
    const onClose = vi.fn();
    render(
      <HelpAlarm
        test={false}
        speech={speech}
        alarm={alarm}
        vibration={vibration}
        onClose={onClose}
        now={now}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: "I'm here" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stops sound and vibration and returns focus on close', () => {
    const { speech } = fakeSpeech();
    const { alarm, calls } = fakeAlarm();
    const { vibration, calls: vCalls } = fakeVibration();
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const view = render(
      <HelpAlarm
        test={false}
        speech={speech}
        alarm={alarm}
        vibration={vibration}
        onClose={() => undefined}
        now={now}
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole('alertdialog'));
    view.unmount();
    expect(calls).toEqual(['start', 'stop']);
    expect(vCalls).toEqual(['start', 'stop']);
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('retries a blocked bell on the next user input', async () => {
    const ctx = new FakeAudioContext();
    ctx.state = 'suspended';
    ctx.blocked = true;
    const scheduler = new FakeScheduler();
    const alarm = createAlarm(() => ctx, scheduler);
    const { speech } = fakeSpeech();
    const { vibration } = fakeVibration();
    render(
      <HelpAlarm
        test={false}
        speech={speech}
        alarm={alarm}
        vibration={vibration}
        onClose={() => undefined}
        now={now}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(alarm.isBlocked).toBe(true);
    expect(ctx.oscillators).toHaveLength(0);

    ctx.blocked = false;
    fireEvent.keyDown(window, { key: 'a' });
    await act(async () => {
      await Promise.resolve();
    });
    expect(alarm.isBlocked).toBe(false);
    expect(ctx.oscillators.length).toBeGreaterThan(0);
  });
});
