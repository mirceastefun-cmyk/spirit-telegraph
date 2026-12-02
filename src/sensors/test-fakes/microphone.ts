import type { AudioContextState, MicrophoneAdapter } from '../microphone';

export interface FakeMicrophone extends MicrophoneAdapter {
  /** Delivers one Level to the listener, if started. */
  emitLevel(level: number, t: number): void;
  /** Simulates the stream ending (device unplugged). */
  end(): void;
  /** Lets the next resume() succeed. */
  allowResume(): void;
  /** Sets the state start() reports; call before start(). */
  setInitialState(state: AudioContextState): void;
  readonly started: boolean;
  readonly startCount: number;
  readonly stopCount: number;
  readonly resumeCount: number;
  /** When set, the next start() rejects with this error. */
  failNextStart(error: unknown): void;
}

/** Test double for MicrophoneAdapter. */
export function createFakeMicrophone(initialState: AudioContextState = 'running'): FakeMicrophone {
  let onLevel: ((level: number, t: number) => void) | null = null;
  let onEnded: (() => void) | null = null;
  let startedFlag = false;
  let state: AudioContextState = initialState;
  let initial: AudioContextState = initialState;
  let resumeAllowed = false;
  let startCount = 0;
  let stopCount = 0;
  let resumeCount = 0;
  let nextError: unknown = null;

  return {
    get contextState() {
      return state;
    },
    get started() {
      return startedFlag;
    },
    get startCount() {
      return startCount;
    },
    get stopCount() {
      return stopCount;
    },
    get resumeCount() {
      return resumeCount;
    },
    start(l, e) {
      startCount++;
      if (nextError !== null) {
        const err = nextError;
        nextError = null;
        return Promise.reject(err);
      }
      onLevel = l;
      onEnded = e;
      startedFlag = true;
      state = initial;
      return Promise.resolve();
    },
    stop() {
      stopCount++;
      startedFlag = false;
      onLevel = null;
      onEnded = null;
    },
    resume() {
      resumeCount++;
      if (resumeAllowed) state = 'running';
      return Promise.resolve(state);
    },
    emitLevel(level, t) {
      onLevel?.(level, t);
    },
    end() {
      const cb = onEnded;
      startedFlag = false;
      onLevel = null;
      onEnded = null;
      cb?.();
    },
    allowResume() {
      resumeAllowed = true;
    },
    setInitialState(s) {
      initial = s;
    },
    failNextStart(error) {
      nextError = error;
    },
  };
}
