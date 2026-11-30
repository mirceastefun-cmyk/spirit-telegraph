import type { AudioContextLike, AudioParamLike, Scheduler } from './audio-types';

/** Test doubles for the output adapters. Not imported by app code. */
export interface FakeNodeRecord {
  kind: 'oscillator' | 'gain';
  frequency?: number;
  started?: number;
  stopped?: number;
  peak?: number;
}

export class FakeAudioContext implements AudioContextLike {
  state = 'running';
  currentTime = 0;
  destination = {};
  resumeCalls = 0;
  /** When set, resume() rejects (blocked) until this is cleared. */
  blocked = false;
  oscillators: FakeNodeRecord[] = [];
  gains: FakeNodeRecord[] = [];

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.blocked) return Promise.reject(new Error('NotAllowedError'));
    this.state = 'running';
    return Promise.resolve();
  }

  createOscillator() {
    const rec: FakeNodeRecord = { kind: 'oscillator' };
    this.oscillators.push(rec);
    return {
      type: 'sine',
      get frequency(): AudioParamLike {
        return param((v) => (rec.frequency = v));
      },
      connect: () => undefined,
      start: (when?: number) => {
        rec.started = when ?? 0;
      },
      stop: (when?: number) => {
        rec.stopped = when ?? 0;
      },
    };
  }

  createGain() {
    const rec: FakeNodeRecord = { kind: 'gain' };
    this.gains.push(rec);
    return {
      gain: param((v) => (rec.peak ??= v)),
      connect: () => undefined,
    };
  }
}

function param(onSet: (v: number) => void): AudioParamLike {
  return {
    set value(v: number) {
      onSet(v);
    },
    get value() {
      return 0;
    },
    setValueAtTime: (v: number) => onSet(v),
    linearRampToValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
  } as AudioParamLike;
}

export class FakeScheduler implements Scheduler {
  private next = 1;
  readonly timers = new Map<number, { fn: () => void; ms: number }>();

  setInterval(fn: () => void, ms: number): unknown {
    const id = this.next++;
    this.timers.set(id, { fn, ms });
    return id;
  }

  clearInterval(handle: unknown): void {
    this.timers.delete(handle as number);
  }

  /** Fires every active interval once. */
  fire(): void {
    for (const t of [...this.timers.values()]) t.fn();
  }
}
