import { describe, expect, it, vi } from 'vitest';
import { FFT_SIZE, createMicrophoneAdapter, rmsLevel } from './microphone';
import type { MicrophoneDeps } from './microphone';

function makeTrack() {
  const listeners: Record<string, Array<() => void>> = {};
  return {
    stop: vi.fn(),
    addEventListener: (type: string, cb: () => void) => {
      (listeners[type] ??= []).push(cb);
    },
    fire(type: string) {
      for (const cb of listeners[type] ?? []) cb();
    },
  };
}

function makeRig(opts: { contextState?: string; resumeState?: string } = {}) {
  const track = makeTrack();
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const analyser = {
    fftSize: 0,
    connect: vi.fn(),
    getFloatTimeDomainData: vi.fn((a: Float32Array) => {
      a.fill(0.5);
    }),
  };
  const sourceNode = { connect: vi.fn(), disconnect: vi.fn() };
  const ctx = {
    state: opts.contextState ?? 'running',
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => {
      if (opts.resumeState) ctx.state = opts.resumeState;
      return Promise.resolve();
    }),
    createOscillator: vi.fn(),
    createGain: vi.fn(),
    createAnalyser: vi.fn(() => analyser),
    createMediaStreamSource: vi.fn(() => sourceNode),
    close: vi.fn(() => Promise.resolve()),
  };
  const getUserMedia = vi.fn<(c: MediaStreamConstraints) => Promise<MediaStream>>(() => Promise.resolve(stream));
  const frames: Array<() => void> = [];
  const cancelFrame = vi.fn();
  const deps = {
    getUserMedia,
    createContext: () => ctx,
    requestFrame: (cb: () => void) => {
      frames.push(cb);
      return frames.length;
    },
    cancelFrame,
  } as unknown as MicrophoneDeps;
  const step = (): void => {
    const cb = frames.shift();
    cb?.();
  };
  return { track, stream, analyser, sourceNode, ctx, getUserMedia, frames, cancelFrame, deps, step };
}

describe('rmsLevel', () => {
  it('is 0 for an empty buffer and for silence', () => {
    expect(rmsLevel([])).toBe(0);
    expect(rmsLevel(new Float32Array(16))).toBe(0);
  });

  it('is the root mean square over the whole buffer', () => {
    // Only the last sample is non-zero: RMS = sqrt(1/4) = 0.5.
    expect(rmsLevel([0, 0, 0, 1])).toBeCloseTo(0.5, 10);
    expect(rmsLevel([1, -1, 1, -1])).toBeCloseTo(1, 10);
  });

  it('clamps to 1', () => {
    expect(rmsLevel([3, 3])).toBe(1);
  });
});

describe('createMicrophoneAdapter', () => {
  it('requests audio with processing disabled', async () => {
    const rig = makeRig();
    await createMicrophoneAdapter(rig.deps).start(vi.fn(), vi.fn());
    expect(rig.getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  });

  it('sets fftSize to 2048 and connects the source to the analyser', async () => {
    const rig = makeRig();
    await createMicrophoneAdapter(rig.deps).start(vi.fn(), vi.fn());
    expect(FFT_SIZE).toBe(2048);
    expect(rig.analyser.fftSize).toBe(2048);
    expect(rig.sourceNode.connect).toHaveBeenCalledWith(rig.analyser);
  });

  it('reads the analyser once per frame and reports the RMS of the whole buffer', async () => {
    const rig = makeRig();
    const onLevel = vi.fn();
    await createMicrophoneAdapter(rig.deps).start(onLevel, vi.fn());
    expect(rig.analyser.getFloatTimeDomainData).not.toHaveBeenCalled();
    rig.step();
    expect(rig.analyser.getFloatTimeDomainData).toHaveBeenCalledTimes(1);
    const buf = rig.analyser.getFloatTimeDomainData.mock.calls[0]?.[0] as Float32Array;
    expect(buf.length).toBe(2048);
    expect(onLevel).toHaveBeenCalledTimes(1);
    expect(onLevel.mock.calls[0]?.[0]).toBeCloseTo(0.5, 6);
    rig.step();
    expect(rig.analyser.getFloatTimeDomainData).toHaveBeenCalledTimes(2);
    expect(onLevel).toHaveBeenCalledTimes(2);
  });

  it('stops tracks, cancels the loop and closes the context on stop()', async () => {
    const rig = makeRig();
    const onLevel = vi.fn();
    const mic = createMicrophoneAdapter(rig.deps);
    await mic.start(onLevel, vi.fn());
    mic.stop();
    expect(rig.track.stop).toHaveBeenCalledTimes(1);
    expect(rig.cancelFrame).toHaveBeenCalled();
    expect(rig.sourceNode.disconnect).toHaveBeenCalled();
    expect(rig.ctx.close).toHaveBeenCalled();
    // A frame already queued does nothing after stop.
    rig.step();
    expect(onLevel).not.toHaveBeenCalled();
    expect(() => {
      mic.stop();
    }).not.toThrow();
  });

  it('reports contextState from the context after start', async () => {
    const running = makeRig({ contextState: 'running' });
    const a = createMicrophoneAdapter(running.deps);
    await a.start(vi.fn(), vi.fn());
    expect(a.contextState).toBe('running');

    const suspended = makeRig({ contextState: 'suspended' });
    const b = createMicrophoneAdapter(suspended.deps);
    await b.start(vi.fn(), vi.fn());
    expect(b.contextState).toBe('suspended');
  });

  it('resume() updates the state', async () => {
    const rig = makeRig({ contextState: 'suspended', resumeState: 'running' });
    // start() itself calls resume(); make the first call a no-op to stay suspended.
    rig.ctx.resume.mockImplementationOnce(() => Promise.resolve());
    const mic = createMicrophoneAdapter(rig.deps);
    await mic.start(vi.fn(), vi.fn());
    expect(mic.contextState).toBe('suspended');
    expect(await mic.resume()).toBe('running');
    expect(mic.contextState).toBe('running');
  });

  it('calls onEnded and cleans up when the track ends', async () => {
    const rig = makeRig();
    const onEnded = vi.fn();
    await createMicrophoneAdapter(rig.deps).start(vi.fn(), onEnded);
    rig.track.fire('ended');
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(rig.track.stop).toHaveBeenCalled();
  });

  it('rejects with the original error and stops the stream if setup fails', async () => {
    const rig = makeRig();
    const boom = new Error('no audio');
    rig.deps.createContext = () => {
      throw boom;
    };
    await expect(createMicrophoneAdapter(rig.deps).start(vi.fn(), vi.fn())).rejects.toBe(boom);
    expect(rig.track.stop).toHaveBeenCalled();
  });

  it('propagates a getUserMedia rejection', async () => {
    const rig = makeRig();
    const denied = new DOMException('no', 'NotAllowedError');
    rig.getUserMedia.mockRejectedValueOnce(denied);
    await expect(createMicrophoneAdapter(rig.deps).start(vi.fn(), vi.fn())).rejects.toBe(denied);
  });

  it('rejects with NotSupportedError when there is no getUserMedia', async () => {
    const mic = createMicrophoneAdapter({ requestFrame: () => 0, cancelFrame: () => undefined });
    await expect(mic.start(vi.fn(), vi.fn())).rejects.toMatchObject({ name: 'NotSupportedError' });
  });
});
