# Design Document

## Overview

The Knock channel adds a microphone sensor and two pure decoders to the existing signal pipeline. A `KnockSensor` (in `src/sensors`) wraps a `MicrophoneAdapter`, runs an onset `KnockDetector` (in `src/core/knock`, new) and emits `SignalEvent`s with `source: 'knock'`, exactly like `attachSwitchInput` emits `source: 'switch'` events today. The `SignalRouter` already knows how to route `SignalEvent`s to the active screen's decoder; it needs one addition — knock events bypass the Morse/switch-only decoders and go to `YesNoDecoder` (reused as-is, already source-filterable), the `Scanner` (reused; its `feed` guard gains one `'pulse'` case, task 7.1), a new `HelpKnockDetector`, and, when Tap_Spelling is on, the existing `TapDecoder` (already written for `source: 'knock'` pulses).

This is an evening of work because almost everything needed already exists: `SignalEvent`, `YesNoDecoder`, `TapDecoder`, `Scanner`, `Storage_Adapter` sanitisation pattern, `Settings_Panel` field components, `HelpAlarm`, i18n plumbing, and the Web Audio adapter pattern used by `sounder.ts`/`alarm.ts`. New code is: one pure `KnockDetector`, one pure `HelpKnockDetector`, one `MicrophoneAdapter` + `KnockSensor`, a handful of `Settings_Panel` fields, and small `SignalRouter`/`SpellScreen` wiring.

## Architecture

```
MicrophoneAdapter (real: getUserMedia+AnalyserNode, fake: test hook)
        │ Level samples (0..1) + capture time
        ▼
   KnockSensor (src/sensors/knock.ts)
        │  - owns Noise_Floor adaptation via KnockDetector
        │  - applies Sound_Guard (discards Levels while App_Sound plays + 300ms)
        │  - tracks Knock_Status, retry-on-error-only-after-toggle rule
        ▼  SignalEvent{type:'pulse', source:'knock', channel:0}
   SignalRouter.feed/tick (existing, extended)
        │                      │                         │
        ▼ yesno screen         ▼ phrases screen           ▼ every screen
   YesNoDecoder (reused)   Scanner.feed (+pulse)     HelpKnockDetector (new, src/core/commands)
        │                      │                         │
        ▼ Answer_Bus           ▼ onSelect                 ▼ onLongHold-style callback → openHelp()
                                                     (spell screen, Tap_Spelling on)
                                                           ▼
                                                     TapDecoder (reused) → Spell_Bus
                                                     (HELP token → openHelp, not the Spell_Bus)
```

On the Spell screen with Tap_Spelling on, the `HelpKnockDetector` is bypassed (see "Help on the Spell screen" below).

`KnockDetector` and `HelpKnockDetector` live in `src/core` (pure, no DOM, no timers) so they are unit- and property-tested the same way as `MorseDecoder` and `LongHoldDetector`. `KnockSensor` and `MicrophoneAdapter` live in `src/sensors`, mirroring `switch.ts` and `clock.ts`. The Settings_Panel, Store and Storage_Adapter changes follow the exact pattern already used for `twoSwitchMode`/`sounderOn`.

## Components and Interfaces

### 1. `src/core/knock/knock-detector.ts` (new, pure)

```ts
export type Sensitivity = 'low' | 'medium' | 'high';

/** Implements knock-input R3.4 — the only place the multipliers are defined. */
export const SENSITIVITY_TABLE: Record<Sensitivity, number> = {
  low: 6,
  medium: 4,
  high: 2.5,
};

export const MINIMUM_LEVEL = 0.02; // single constant, R3 Glossary "Minimum_Level"
const REFRACTORY_MS = 150;
const NOISE_FLOOR_ALPHA = 0.1;

export interface KnockDetectorConfig {
  readonly sensitivity?: Sensitivity; // default 'medium'
}

export class KnockDetector {
  constructor(config?: KnockDetectorConfig);
  setSensitivity(s: Sensitivity): void;
  /** Current Onset_Threshold, for the Level_Meter. */
  get threshold(): number;
  /**
   * Feeds one Level sample captured at `t` ms. Returns a Knock_Event-shaped
   * pulse (t, no source/channel — the sensor adds those) when an onset fires,
   * else null. Pure: no timers, no Date.now, no randomness.
   * Implements knock-input R3.1–R3.8
   */
  feed(level: number, t: number): { t: number } | null;
}
```

State: `noiseFloor`, `refractoryUntil: number | null`, `aboveThreshold: boolean` (tracks whether the last sample was above threshold, for the rising-edge check). `feed` logic: if `t < refractoryUntil`, ignore (still updates nothing); else compute `threshold = max(MINIMUM_LEVEL, noiseFloor * SENSITIVITY_TABLE[sensitivity])`; if not `aboveThreshold` and `level > threshold`, fire — set `aboveThreshold = true`, `refractoryUntil = t + REFRACTORY_MS`, return `{ t }`; if `level <= threshold`, set `aboveThreshold = false` and update `noiseFloor` by EMA (only while not mid-knock, i.e. only when `aboveThreshold` is false at the start of this call); if `level > threshold` while already `aboveThreshold`, no new event and no floor update (knock in progress).

### 2. `src/core/commands/help-knock-detector.ts` (new, pure)

```ts
const HELP_KNOCK_COUNT = 8;
const HELP_KNOCK_GAP_MS = 600;

export class HelpKnockDetector {
  /** Implements knock-input R11.1, R11.2, R11.5 */
  feed(t: number): boolean; // true exactly when the run just reached 8+
}
```

Internal: `count`, `lastT: number | null`. On `feed(t)`: if `lastT !== null && t - lastT >= HELP_KNOCK_GAP_MS`, reset `count = 0`. Increment `count`; set `lastT = t`. Return `count >= HELP_KNOCK_COUNT`. (Returns true on every call once the run is at or past 8, matching "the rule as met"; the router only needs the first true to raise the alarm, and raising it again while already open is a no-op per existing `openHelp`.)

### 3. `src/sensors/microphone.ts` (new)

```ts
export type KnockStatus = 'off' | 'starting' | 'listening' | 'error';
export type MicErrorReason = 'denied' | 'not-found' | 'unsupported' | 'ended';

export type AudioContextState = 'running' | 'suspended';

export interface MicrophoneAdapter {
  /** Implements knock-input R7.2, R7.3 */
  start(onLevel: (level: number, t: number) => void, onEnded: () => void): Promise<void>;
  stop(): void;
  /**
   * State of the underlying AudioContext after start(). 'suspended' means the
   * browser blocked audio because no user gesture has happened yet.
   */
  readonly contextState: AudioContextState;
  /** Calls AudioContext.resume(); resolves with the resulting state. */
  resume(): Promise<AudioContextState>;
}

export function createMicrophoneAdapter(): MicrophoneAdapter; // real: getUserMedia + AnalyserNode via rAF
```

Real implementation: `getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`, builds an `AnalyserNode` (reusing `AudioContextLike` from `src/output/audio-types.ts`) with `fftSize = 2048`, reads `getFloatTimeDomainData` once per `requestAnimationFrame` into a 2048-sample buffer, computes the RMS of the whole buffer → Level in [0, 1], calls `onLevel(level, nowMs())`. At 48 kHz, 2048 samples span about 43 ms, which is longer than one animation frame (about 16.7 ms at 60 Hz). Consecutive reads therefore overlap, and a short knock that falls between two reads is still inside the buffer of the next read. Peak or RMS over the whole buffer both work; RMS is used. The 150 ms Refractory_Period in `KnockDetector` prevents the overlap from counting one knock twice.

**Autoplay policy.** An `AudioContext` created without a user gesture starts in the `suspended` state and would listen to nothing. After creating the context, `start()` calls `resume()` and records `contextState`. `KnockSensor` handles the result (see section 4). `contextState` and `resume()` are part of the adapter interface so the fake can simulate a suspended context: the fake's `start()` sets `contextState` to a configurable initial value (default `'running'`), and its `resume()` returns `'running'` only after the test calls `fake.allowResume()` (before that it stays `'suspended'`). `stop()` stops every `MediaStreamTrack` and cancels the rAF loop. Rejections from `getUserMedia` are mapped to `MicErrorReason` by `DOMException.name` (`NotAllowedError` → `denied`, `NotFoundError` → `not-found`) by the caller (`KnockSensor`), keeping the adapter a thin wrapper per R7.1.

A fake implementation (`src/sensors/test-fakes/microphone.ts`, mirrors `src/app/test-fakes/speech.ts`) lets tests inject levels directly.

### 4. `src/sensors/knock.ts` (new) — `KnockSensor`

```ts
export interface KnockSensorOptions {
  readonly adapter: MicrophoneAdapter;
  readonly getSensitivity: () => Sensitivity;
  /** True while any App_Sound is playing (R8). */
  readonly isSoundPlaying: () => boolean;
  readonly onEvent: (event: SignalEvent) => void;
  readonly onStatus: (status: KnockStatus, reason?: MicErrorReason) => void;
  readonly onLevel?: (level: number, threshold: number) => void; // for the Level_Meter
  /** Shows or clears the "Press any key or tap the screen to start listening" message. */
  readonly onNeedsGesture?: (needsGesture: boolean) => void;
  /** Where to attach the gesture listeners; defaults to `window`. Injectable for tests. */
  readonly gestureTarget?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
}

export interface KnockSensorControls {
  start(): Promise<void>; // R1.3, R2.1, R2.3 (no-op if already starting/listening)
  stop(): void; // R1.5, R1.6, R2.2, R2.4
}

export function createKnockSensor(options: KnockSensorOptions): KnockSensorControls;
```

Owns one `KnockDetector` instance (recreated on `start()`), applies the Sound_Guard: Levels are fed to the detector only when `!isSoundPlaying()` and at least 300 ms have passed since sound last stopped; guarded samples are dropped entirely (not fed to `feed`), so the detector's rising-edge state sees a genuine gap and requires a fresh rising edge afterward (R8.3) without special-casing. Tracks `knockCount` for the counter (R5.3) by counting emitted events, not samples.

**Suspended context on automatic restart.** When Knock_Input was on at the last visit, the app restarts it on load without a user gesture, so the browser leaves the `AudioContext` suspended. After `adapter.start()` resolves, `KnockSensor` checks `adapter.contextState`:
- `'running'`: status becomes `listening`.
- `'suspended'`: the sensor awaits `adapter.resume()`. If the result is `'running'`, status becomes `listening`. If it is still `'suspended'`, the sensor calls `onNeedsGesture(true)` and adds one-shot `keydown` and `pointerdown` listeners on `gestureTarget`. On the first of those events it calls `adapter.resume()`. When the state becomes `'running'`, it removes both listeners, calls `onNeedsGesture(false)` and sets status `listening`. If the state is still `'suspended'`, the listeners stay in place for the next interaction.
- `stop()` removes the listeners and clears the message, so no listener outlives the sensor.

The Settings_Panel and the Spell, Yes/No and Phrases screens show the message from the i18n key `knock.needsGesture` while `needsGesture` is true (polite live region). Strings: en "Press any key or tap the screen to start listening"; ro "Apasă orice tastă sau atinge ecranul pentru a începe ascultarea". The suspended state is not an error: no retry is needed and the R2.3 rule is unchanged.

A `src/sensors/test-fakes/knock-test-hook.ts` attaches `window.__spiritTelegraphKnockTestHook = { injectLevel(level, t), injectKnock(t) }` for Playwright (R7.5, R7.6). It is installed only when `import.meta.env.VITE_KNOCK_TEST_HOOK === '1'`:

```ts
if (import.meta.env.VITE_KNOCK_TEST_HOOK === '1') {
  installKnockTestHook(sensor);
}
```

`scripts/e2e-server.mjs` runs `npm run build`, which is a production build, so a check on `MODE` would remove the hook from the e2e run. Instead the script passes the flag through the environment of the spawned build process, which works in PowerShell (no bash-style `VAR=1 cmd` prefix):

```js
const build = spawnSync('npm run build', {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, VITE_KNOCK_TEST_HOOK: '1' },
});
```

The GitHub Pages deploy workflow does not set the flag. Vite replaces `import.meta.env.VITE_KNOCK_TEST_HOOK` with a literal at build time, so the condition is statically false in the deploy build and the hook code is dead-code eliminated from the bundle. A build test greps the deploy bundle for `__spiritTelegraphKnockTestHook` and expects no match. No new dependency is needed.

### 5. Store / Storage_Adapter changes

`Settings` gains:
```ts
knockEnabled: boolean;        // default false (R1.2)
knockSensitivity: Sensitivity; // default 'medium' (R4.2)
tapSpellingEnabled: boolean;  // default false (R13.8)
```
`sanitiseSettings` gains the same `pick`/`bool` calls already used for `twoSwitchMode`/`theme` (R1.8, R4.6). No new storage keys — these live inside the existing `settings` blob, so `saveSettings`/`loadSettings` need no change beyond the `Settings` interface and defaults.

### 6. `SignalRouter` changes

Add `helpKnockDetector: { feed(t: number): boolean }` and `knockSource` handling to `SignalRouterDeps`:
- `feed(event)`: when `event.source === 'knock'`, call `deps.helpKnockDetector.feed(event.t)` first (every screen, even if blocked — mirrors how `longHoldDetector.feed` runs before the blocked check) and call `deps.onHelpKnockRule()` if it returns true; then, unless blocked, continue to the existing per-screen switch: on `yesno` feed `this.yesNo` (already source-agnostic — `YesNoDecoder` optionally filters by `source`, so the existing instance stays unfiltered to accept both switch and knock, satisfying R9.1 without a second decoder instance); on `phrases` feed `this.scanner` (it only checks `event.type === 'down'`, but knock events are `type: 'pulse'` — the router normalizes: a knock pulse routed to the scanner is fed as a synthetic `down`+`up` pair, or more simply `Scanner.feed` gains a one-line check `event.type === 'down' || event.type === 'pulse'`, which is a tiny, low-risk change isolated to the Scanner's existing `feed` guard); on `spell`, if `tapSpellingEnabled`, feed `this.tapDecoder` (new instance alongside `this.morse`), else ignore (R10.2).
- Switch events are unaffected; this is strictly additive.

**Help on the Spell screen (Tap_Spelling on).** The 600 ms `HelpKnockDetector` rule must not run here. A tap-code letter is a row group, a pause, then a column group, and the knocks inside each group are quick. T = 4+4, Y = 5+4, Z = 5+5 and SPEAK = 6+3 add up to 8 or more knocks, and with a pause under 600 ms between the groups the detector would see one run of 8 and raise the alarm by mistake. So the router chooses the Help source per event:
- `source === 'knock'` and screen is `spell` and `tapSpellingEnabled`: do not call `helpKnockDetector.feed`. Feed `this.tapDecoder`. If it returns `{ kind: 'command', name: 'HELP' }`, call the same `deps.onHelpKnockRule()` (wired to `openHelp()`) and do not publish that token on the Spell_Bus. Other tokens go to the Spell_Bus as before.
- Every other knock case (any other screen, or `spell` with Tap_Spelling off): `helpKnockDetector.feed` as described above, unchanged.
- The `tick` on the Spell screen with Tap_Spelling on also routes a returned HELP token the same way (the decoder returns HELP from `feed`, but the router handles the token wherever it appears).

**TapDecoder facts (read from `src/core/tapcode/tap-decoder.ts` and its tests).**
- HELP: the decoder counts pulses per group. When a pulse arrives with a gap under the inter-group threshold and the group count reaches 8 (`HELP_PULSE_COUNT`), `feed` returns exactly `[{ kind: 'command', name: 'HELP' }]` on that 8th pulse, resets the character and enters a cooldown. Further pulses in the burst are swallowed, and the next letter decodes normally after the burst ends. So 8 or more knocks in one group means HELP, and a row of 6 (commands) is the largest valid row.
- Default timings (constructor defaults, which adapt by EMA): knock interval 200 ms, group pause 600 ms, letter pause 1800 ms. Derived thresholds: inter-group = (200 + 600) / 2 = 400 ms, inter-letter = (600 + 1800) / 2 = 1200 ms. A gap under 400 ms continues the current group, a gap from 400 ms up to under 1200 ms separates row from column, and a gap of 1200 ms or more ends the letter.
- A 500 ms pause between row and column is at or above 400 ms and below 1200 ms, so with the default timings it does separate the groups. Intra-group gaps of 200 ms are under 400 ms and under 600 ms, so they are both one group for the decoder and "quick" for the old Help rule. No discrepancy with the 500 ms test pause.

This keeps `YesNoDecoder`/`Scanner` untouched in their own test suites and adds one conditional branch each.

### 7. `SpellScreen` / Tap_Grid (R13)

When `tapSpellingEnabled`, `SpellScreen` renders a `TapGrid` component (new, `src/app/TapGrid.tsx`) showing the 5×5 grid with row/column numbers as text, highlighting the in-progress row/column (outline + text marker, never colour-only, matching `design.md`'s "pair color with text/shape" rule). It subscribes to the same `spellBus` character/command tokens already wired for Morse (R13.2, R13.6) — no new bus.

### 8. `SettingsPanel` additions

Three new fields using the existing `Toggle`/`SelectField` components: Knock_Input toggle (+ Knock_Message text, + "Sound is analysed on this device…" privacy line, + Level_Meter + Knocks_Counter while listening), Sensitivity `SelectField`, Tap_Spelling toggle. All strings come from `en.json`/`ro.json` (R6.1).

## Data Models

```ts
// src/core/knock/knock-detector.ts
export type Sensitivity = 'low' | 'medium' | 'high';

// src/sensors/microphone.ts
export type KnockStatus = 'off' | 'starting' | 'listening' | 'error';
export type MicErrorReason = 'denied' | 'not-found' | 'unsupported' | 'ended';
```

No new persisted shapes beyond three `Settings` fields (above); `HistoryEntry`, `Phrase`, etc. are untouched.

## Error Handling

- `getUserMedia` rejection → `KnockSensor` maps `DOMException.name` to `MicErrorReason`, sets `Knock_Status = 'error'`, calls `onStatus('error', reason)`, releases any partial resources (R2.2, R6.2–R6.4).
- Browser without `getUserMedia` → detected before calling it; `Knock_Status` stays `off`, reason `unsupported`, toggle not turned on (R6.4).
- Stream `ended` event while `listening` → `onStatus('error', 'ended')`, tracks stopped (R2.4).
- Retry gating: `KnockSensor` only calls `adapter.start()` again when `KnockSensorControls.start()` is invoked explicitly by the user flipping the toggle; it never auto-retries from `error` (R2.3).
- Storage failures: unchanged, handled by the existing `Storage_Adapter` degraded flag.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: One knock, with or without ringing, yields exactly one Knock_Event

For any single onset (a Level rising from at or below the Onset_Threshold to above it) followed by any sequence of decaying Levels that stay above the Minimum_Level for no longer than the Refractory_Period and never produce a second genuine rising edge after the refractory period ends, feeding the Level samples to `KnockDetector` in timestamp order SHALL produce exactly one Knock_Event.

**Validates: Requirements 3.1, 3.2, 3.3, 12.1**

### Property 2: Well-separated knocks yield one event each

For any n ≥ 1 onsets whose rising edges are spaced at least 250 ms apart, feeding the resulting Level timeline to `KnockDetector` SHALL produce exactly n Knock_Events, one per onset.

**Validates: Requirements 3.1, 12.2**

### Property 3: Sub-threshold noise never knocks

For any sequence of Level samples that never exceeds the Onset_Threshold computed from the Minimum_Level, the running Noise_Floor and the current Sensitivity's multiplier, `KnockDetector.feed` SHALL return null for every sample.

**Validates: Requirements 3.4, 3.7, 12.3**

### Property 4: Onset_Threshold is the larger of Minimum_Level and scaled Noise_Floor, for any Sensitivity

For any Noise_Floor value and any Sensitivity (including a Sensitivity change applied mid-stream), the `KnockDetector`'s threshold at the moment of each sample SHALL equal `max(Minimum_Level, NoiseFloor × SENSITIVITY_TABLE[sensitivity])`, using the multiplier in effect at that sample, with Noise_Floor held unchanged while a knock is in progress and updated only while no knock is in progress.

**Validates: Requirements 3.4, 3.5, 3.6, 4.4**

### Property 5: KnockDetector is deterministic

For any fixed sequence of (level, timestamp) samples and a fixed initial Sensitivity, feeding that sequence to two separate `KnockDetector` instances SHALL produce the same sequence of Knock_Events from both.

**Validates: Requirements 3.8, 12.4**

### Property 6: Invalid persisted knock settings fall back to their defaults

For any raw value that is not a boolean, sanitising it as `knockEnabled` SHALL yield `false`; for any raw value that is not one of `'low' | 'medium' | 'high'`, sanitising it as `knockSensitivity` SHALL yield `'medium'`.

**Validates: Requirements 1.8, 4.6**

### Property 7: The Sound_Guard discards every Level inside its window and demands a fresh rising edge after

For any timeline that interleaves App_Sound start/stop markers with Level samples, every Level sample whose capture time falls between a sound start and 300 ms after the matching sound stop SHALL be discarded by `KnockSensor` before it reaches `KnockDetector`, and the first Level sample accepted after such a window SHALL only produce a Knock_Event if it is itself a rising edge above the then-current Onset_Threshold.

**Validates: Requirements 8.1, 8.2, 8.3**

### Property 8: The Knocks_Counter equals the number of Knock_Events emitted

For any sequence of Level samples fed to a listening `KnockSensor`, the Knocks_Counter after processing the whole sequence SHALL equal the number of Knock_Events the sensor emitted.

**Validates: Requirements 5.3**

### Property 9: Help_Knock_Detector reports the rule as met if and only if the current run has reached 8

For any sequence of knock timestamps, `HelpKnockDetector.feed` SHALL return `true` on a timestamp if and only if the number of consecutive timestamps up to and including it — where "consecutive" means every gap between neighboring timestamps in that run is under 600 ms — is at least 8; in particular, any sequence of fewer than 8 knocks, or any sequence containing a gap of 600 ms or more measured from the start of the run, SHALL never return `true` before a fresh run of 8 accumulates after that gap.

**Validates: Requirements 11.1, 11.2, 12.5**

### Property 10: Answering Yes/No by knock never raises Help

For any sequence of 1 or 2 knock timestamps with no further knocks, feeding them to a fresh `HelpKnockDetector` SHALL never return `true`.

**Validates: Requirements 11.6**

### Property 11: Spell screen without Tap_Spelling ignores Knock_Events except for Help

For any sequence of Knock_Events delivered to the `SignalRouter` while the active screen is `spell` and Tap_Spelling is off, no Morse tokens, answers or scanner selections SHALL result from those events, while the Help_Knock_Detector SHALL still observe every one of them.

**Validates: Requirements 10.2**

### Property 12: With Tap_Spelling on, Help is raised only by a group of 8 or more knocks

For any sequence of tap-code letters and row-6 commands, each knocked as a row group and a column group with intra-group gaps of 200 ms (under 400 ms, so also under 600 ms), a pause of 500 ms between the groups and a letter pause of at least 1200 ms between symbols, the `SignalRouter` on the Spell screen with Tap_Spelling on SHALL NOT raise Help. A group of 8 or more knocks with the same intra-group gaps SHALL raise Help exactly once.

**Validates: Requirements 13.9, 13.10, 13.11**

## Testing Strategy

**Unit tests** (example-based, next to each new file): Settings defaults (1.2, 4.2), toggle on/off → status transitions (1.3–1.6, 2.1–2.4), i18n key presence for every new string in both `en.json`/`ro.json` (6.1), error-reason → message mapping (6.2–6.4), `MicrophoneAdapter` call shape with AEC/NS/AGC false via a mocked `getUserMedia` (7.2), rAF-driven read cadence (7.3), track cleanup on stop/unmount (1.5, 1.6, 7.4), suspended-context handling with the fake adapter (resume succeeds at once; stays suspended, message shown, first `keydown` or `pointerdown` resumes, listeners removed and message cleared; `stop()` while waiting removes listeners), en and ro `knock.needsGesture` strings present, RMS Level computed over a 2048-sample buffer, Test_Hook installed only when `VITE_KNOCK_TEST_HOOK=1` and absent from the deploy bundle (7.5, 7.6), router wiring for yesno/phrases/spell screens (9.1–9.4, 10.1, 13.1, 13.2, 13.6, 13.7), Tap_Spelling and knock settings persistence round trip (1.7, 4.5, 13.8), Help_Alarm raised from the detector across screens (11.3).

**Property tests** (fast-check, `src/core/knock/knock-detector.property.test.ts` and `src/core/commands/help-knock-detector.property.test.ts`, 100–200 runs, under 2 s each, seed printed on failure, clock values passed as plain numbers — no real timers): Properties 1–10 above. Property 11 is tested as a `SignalRouter` unit/property test in `src/app/signal-router.test.ts` using the router's existing fake decoders. Property 12 (optional, group 9) uses the real `TapDecoder` and the router's help callback in `src/app/signal-router.tap-help.property.test.ts`.

All new pure logic stays in `src/core`, consistent with the "pure core" architecture rule; `src/sensors/knock.ts` and `src/sensors/microphone.ts` are the only places touching the microphone, both behind interfaces fakeable in tests, matching `switch.ts`'s pattern. No new dependencies: Web Audio `AnalyserNode` is a platform API, reusing the existing `AudioContextLike` abstraction from `src/output/audio-types.ts`.
