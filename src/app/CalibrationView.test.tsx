import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calibrationResult } from '@/core/morse/calibration';
import type { SignalEvent } from '@/core/signal/signal-event';
import { CalibrationView } from './CalibrationView';

function setup(lang: 'en' | 'ro' = 'en') {
  let listener: ((event: SignalEvent) => void) | null = null;
  const unsubscribe = vi.fn();
  const onSignal = vi.fn((l: (event: SignalEvent) => void) => {
    listener = l;
    return unsubscribe;
  });
  const onComplete = vi.fn();
  const onCancel = vi.fn();
  render(<CalibrationView lang={lang} onSignal={onSignal} onComplete={onComplete} onCancel={onCancel} />);
  const press = (downAt: number, durationMs: number) => {
    act(() => {
      listener?.({ type: 'down', t: downAt, source: 'switch', channel: 0 });
      listener?.({ type: 'up', t: downAt + durationMs, source: 'switch', channel: 0 });
    });
  };
  return { press, onComplete, onCancel, unsubscribe };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('CalibrationView', () => {
  it('shows the instruction and a 0 / 5 count', () => {
    setup();
    expect(screen.getByText('Press the key 5 times with short presses, like dots, at a speed that feels comfortable.')).toBeTruthy();
    expect(screen.getByText(/Presses received: 0 \/ 5/)).toBeTruthy();
  });

  it('updates the count and the announcer on each press, whatever the duration', () => {
    const { press, onComplete } = setup();
    press(0, 30);
    expect(screen.getByText(/Presses received: 1 \/ 5/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Presses received 1 / 5');
    press(1000, 5000);
    expect(screen.getByText(/Presses received: 2 \/ 5/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Presses received 2 / 5');
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('calls onComplete with the five durations on the fifth press', () => {
    const { press, onComplete } = setup();
    const durations = [100, 250, 90, 400, 60];
    durations.forEach((d, i) => press(i * 10_000, d));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(durations);
    expect(screen.getByRole('status').textContent).toBe(
      `Your dot is ${calibrationResult(durations)} ms`,
    );
  });

  it('calls onCancel on Escape and on the Cancel button', () => {
    const { onCancel } = setup();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel calibration' }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('has no timeout: nothing happens however long the user waits', () => {
    vi.useFakeTimers();
    const { press, onComplete, onCancel } = setup();
    press(0, 100);
    act(() => {
      vi.advanceTimersByTime(60 * 60 * 1000);
    });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByText(/Presses received: 1 \/ 5/)).toBeTruthy();
    press(10_000_000, 120);
    expect(screen.getByText(/Presses received: 2 \/ 5/)).toBeTruthy();
  });

  it('shows the Romanian result text containing the computed dot length', () => {
    const { press } = setup('ro');
    const durations = [120, 130, 110, 125, 115];
    durations.forEach((d, i) => press(i * 1000, d));
    const text = screen.getByRole('status').textContent ?? '';
    expect(text).toContain('Punctul tău este de');
    expect(text).toContain(String(calibrationResult(durations)));
  });
});
