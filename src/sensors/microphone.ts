import type { AudioContextLike, AudioNodeLike } from '@/output/audio-types';
import { defaultAudioContextFactory } from '@/output/audio-types';
import { nowMs } from './clock';

export type KnockStatus = 'off' | 'starting' | 'listening' | 'error';
export type MicErrorReason = 'denied' | 'not-found' | 'unsupported' | 'ended';
export type AudioContextState = 'running' | 'suspended';

/** Thin wrapper over the microphone. Implements knock-input R5.5, R5.6, R7.1–R7.4 */
export interface MicrophoneAdapter {
  /**
   * Opens the microphone and calls `onLevel` once per animation frame.
   * Rejects with the original error (for example a DOMException) when the
   * stream cannot be opened; the caller maps it to a MicErrorReason.
   */
  start(onLevel: (level: number, t: number) => void, onEnded: () => void): Promise<void>;
  /** Stops every track and cancels the read loop. Safe to call repeatedly. */
  stop(): void;
  /** State of the AudioContext after start(). 'suspended' means no user gesture yet. */
  readonly contextState: AudioContextState;
  /** Calls AudioContext.resume(); resolves with the resulting state. */
  resume(): Promise<AudioContextState>;
}

export const FFT_SIZE = 2048;

/** RMS of a time-domain buffer, 0..1 for samples in [-1, 1]. */
export function rmsLevel(buffer: ArrayLike<number>): number {
  const n = buffer.length;
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = buffer[i] ?? 0;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / n));
}

interface AnalyserLike extends AudioNodeLike {
  fftSize: number;
  getFloatTimeDomainData(array: Float32Array<ArrayBuffer>): void;
}

interface MicAudioContext extends AudioContextLike {
  createAnalyser(): AnalyserLike;
  createMediaStreamSource(stream: MediaStream): AudioNodeLike;
  close?(): Promise<void>;
}

export interface MicrophoneDeps {
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createContext?: () => AudioContextLike;
  requestFrame?: (cb: () => void) => number;
  cancelFrame?: (handle: number) => void;
}

function toState(state: string): AudioContextState {
  return state === 'running' ? 'running' : 'suspended';
}

/** Creates the real getUserMedia + AnalyserNode adapter. */
export function createMicrophoneAdapter(deps: MicrophoneDeps = {}): MicrophoneAdapter {
  const requestFrame = deps.requestFrame ?? ((cb) => requestAnimationFrame(cb));
  const cancelFrame = deps.cancelFrame ?? ((h) => {
    cancelAnimationFrame(h);
  });

  let stream: MediaStream | null = null;
  let ctx: MicAudioContext | null = null;
  let source: AudioNodeLike | null = null;
  let frame: number | null = null;
  let running = false;
  let state: AudioContextState = 'suspended';

  const stop = (): void => {
    running = false;
    if (frame !== null) {
      cancelFrame(frame);
      frame = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    source?.disconnect?.();
    source = null;
    if (ctx?.close) void ctx.close().catch(() => undefined);
    ctx = null;
  };

  return {
    get contextState() {
      return state;
    },
    async start(onLevel, onEnded) {
      stop();
      const getUserMedia =
        deps.getUserMedia ??
        (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
          ? (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c)
          : undefined);
      if (!getUserMedia) {
        const err = new Error('Microphone is not supported');
        err.name = 'NotSupportedError';
        throw err;
      }
      const media = await getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      try {
        const context = (deps.createContext ?? defaultAudioContextFactory)() as MicAudioContext;
        ctx = context;
        stream = media;
        const analyser = context.createAnalyser();
        analyser.fftSize = FFT_SIZE;
        source = context.createMediaStreamSource(media);
        source.connect(analyser);
        for (const track of media.getTracks()) {
          track.addEventListener('ended', () => {
            if (stream !== media) return;
            stop();
            onEnded();
          });
        }
        try {
          await context.resume();
        } catch {
          /* state recorded below */
        }
        state = toState(context.state);
        running = true;
        const buffer = new Float32Array(new ArrayBuffer(FFT_SIZE * 4));
        const loop = (): void => {
          if (!running) return;
          analyser.getFloatTimeDomainData(buffer);
          onLevel(rmsLevel(buffer), nowMs());
          frame = requestFrame(loop);
        };
        frame = requestFrame(loop);
      } catch (e) {
        stop();
        for (const track of media.getTracks()) track.stop();
        throw e;
      }
    },
    stop,
    async resume() {
      if (!ctx) return state;
      try {
        await ctx.resume();
      } catch {
        /* keep reported state */
      }
      state = toState(ctx.state);
      return state;
    },
  };
}
