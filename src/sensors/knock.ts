import { KnockDetector } from "@/core/knock/knock-detector";
import type { Sensitivity } from "@/core/knock/knock-detector";
import type { SignalEvent } from "@/core/signal/signal-event";
import { appSoundActivity } from "@/output/sound-activity";
import type {
  KnockStatus,
  MicErrorReason,
  MicrophoneAdapter,
} from "./microphone";

export interface KnockSensorOptions {
  readonly adapter: MicrophoneAdapter;
  readonly getSensitivity: () => Sensitivity;
  /**
   * True while App_Sound plays or fewer than 300 ms have passed since it ended,
   * at time 	 (ms). Levels captured then are discarded. Defaults to the shared
   * tracker. Implements knock-input R8.1, R8.2, R8.4
   */
  readonly isGuarded?: (t: number) => boolean;
  readonly onEvent: (event: SignalEvent) => void;
  readonly onStatus: (status: KnockStatus, reason?: MicErrorReason) => void;
  /** Level and current Onset_Threshold, for the Level_Meter. */
  readonly onLevel?: (level: number, threshold: number) => void;
  /** Called with the number of Knock_Events emitted since start(), for the Knocks_Counter. */
  readonly onCount?: (count: number) => void;
  /** Shows or clears the "press any key or tap the screen" message. */
  readonly onNeedsGesture?: (needsGesture: boolean) => void;
  /** Where the gesture listeners attach; defaults to `window`. */
  readonly gestureTarget?: Pick<
    EventTarget,
    "addEventListener" | "removeEventListener"
  >;
}

export interface KnockSensorControls {
  /** Implements knock-input R1.3, R2.1, R2.3. No-op while starting or listening. */
  start(): Promise<void>;
  /** Implements knock-input R1.5, R1.6, R2.2, R2.4 */
  stop(): void;
  /**
   * Feeds a Level as if the adapter had produced it. Used by the test hook;
   * ignored unless the sensor is listening.
   */
  injectLevel(level: number, t: number): void;
  /**
   * Like injectLevel but works in any status, so e2e runs without a microphone.
   * Only the VITE_KNOCK_TEST_HOOK build exposes it (via the test hook).
   */
  injectLevelForTest(level: number, t: number): void;
  readonly status: KnockStatus;
  readonly knockCount: number;
}

/**
 * Maps a getUserMedia rejection to a MicErrorReason by DOMException name.
 * NotSupportedError and any unknown error map to 'unsupported'.
 * Implements knock-input R2.2, R6.2–R6.4
 */
export function mapMicError(error: unknown): MicErrorReason {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "not-found";
    default:
      return "unsupported";
  }
}

/** Creates the knock sensor. Implements knock-input R1.3–R1.6, R2.1–R2.4, R5.3, R7.5 */
export function createKnockSensor(
  options: KnockSensorOptions,
): KnockSensorControls {
  const { adapter, onEvent, onStatus } = options;
  const target:
    Pick<EventTarget, "addEventListener" | "removeEventListener"> | undefined =
    options.gestureTarget ??
    (typeof window !== "undefined" ? window : undefined);

  let status: KnockStatus = "off";
  let count = 0;
  let generation = 0;
  let detector = new KnockDetector({ sensitivity: options.getSensitivity() });
  let waitingForGesture = false;
  const isGuarded =
    options.isGuarded ?? ((t: number) => appSoundActivity.isGuarded(t));
  /** Set after a guarded sample; the next accepted knock needs a fresh rising edge (R8.3). */
  let needsFreshEdge = false;

  const setStatus = (next: KnockStatus, reason?: MicErrorReason): void => {
    status = next;
    onStatus(next, reason);
  };

  const processLevel = (level: number, t: number): void => {
    detector.setSensitivity(options.getSensitivity());
    if (isGuarded(t)) {
      needsFreshEdge = true;
      options.onLevel?.(level, detector.threshold);
      return;
    }
    if (needsFreshEdge) {
      if (level > detector.threshold) {
        // Still loud after the guard: not a rising edge, so not a knock.
        options.onLevel?.(level, detector.threshold);
        return;
      }
      needsFreshEdge = false;
    }
    const event = detector.feed(level, t);
    options.onLevel?.(level, detector.threshold);
    if (event) {
      count++;
      options.onCount?.(count);
      onEvent(event);
    }
  };

  const handleLevel = (level: number, t: number): void => {
    if (status !== "listening") return;
    processLevel(level, t);
  };

  const clearGesture = (): void => {
    if (!waitingForGesture) return;
    waitingForGesture = false;
    target?.removeEventListener("keydown", onGesture);
    target?.removeEventListener("pointerdown", onGesture);
    options.onNeedsGesture?.(false);
  };

  function onGesture(): void {
    const gen = generation;
    void adapter.resume().then((state) => {
      if (gen !== generation || !waitingForGesture) return;
      if (state === "running") {
        clearGesture();
        setStatus("listening");
      }
    });
  }

  const fail = (reason: MicErrorReason): void => {
    clearGesture();
    adapter.stop();
    setStatus("error", reason);
  };

  return {
    get status() {
      return status;
    },
    get knockCount() {
      return count;
    },
    async start() {
      if (status === "starting" || status === "listening") return;
      const gen = ++generation;
      detector = new KnockDetector({ sensitivity: options.getSensitivity() });
      count = 0;
      needsFreshEdge = false;
      options.onCount?.(0);
      setStatus("starting");
      try {
        await adapter.start(handleLevel, () => {
          if (gen !== generation) return;
          fail("ended");
        });
      } catch (e) {
        if (gen !== generation) return;
        fail(mapMicError(e));
        return;
      }
      if (gen !== generation) {
        adapter.stop();
        return;
      }
      let state = adapter.contextState;
      if (state === "suspended") state = await adapter.resume();
      if (gen !== generation) return;
      if (state === "running") {
        setStatus("listening");
        return;
      }
      if (target) {
        waitingForGesture = true;
        options.onNeedsGesture?.(true);
        target.addEventListener("keydown", onGesture);
        target.addEventListener("pointerdown", onGesture);
      }
      // Levels from a suspended context are silent; stay in 'starting' until resumed.
    },
    stop() {
      generation++;
      clearGesture();
      adapter.stop();
      if (status !== "off") setStatus("off");
    },
    injectLevel(level, t) {
      handleLevel(level, t);
    },
    injectLevelForTest(level, t) {
      processLevel(level, t);
    },
  };
}
