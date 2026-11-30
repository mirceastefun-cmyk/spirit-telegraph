# Design Document

## Overview

`speak-fixes` wires four independent corrections into the existing `speak-app` codebase. None of them introduce a new subsystem; each extends a module that already exists:

1. **Typing speed and calibration** extends `Settings` (`storage-adapter.ts`), `use-signal-input.ts`/`signal-router.ts` (decoder recreation), `SettingsPanel.tsx` and `SpellScreen.tsx`, plus one new pure function `src/core/morse/calibration.ts`.
2. **Kept suggestions** extends `SpellScreen.tsx`'s token-handling effect and reuses `suggest()` from `src/core/prediction/suggestion-engine.ts` and `Composer.replaceCurrentWord`.
3. **Voices hook** extracts the `voiceschanged` listener already duplicated between `SettingsPanel.tsx` and the per-screen `hasVoiceFor` checks into one hook `src/app/use-voices.ts`, and adds a `subscribeVoicesChanged` method to `SpeechAdapter` so fakes can drive it without touching `window`.
4. **Favicon** adds a static SVG asset and a `<link>` tag using `%BASE_URL%`.

No new dependency is required. Everything is built from React, Zustand, the existing `signal-core` types and plain SVG markup.

## Architecture

```
Settings (storage-adapter.ts)
  └─ typingSpeedMs: number  (new field, default 150, range [60,600])

Store (store.ts)
  └─ updateSettings({ typingSpeedMs }) — already generic, no change needed
     (sanitiseSettings gets a new clamp for typingSpeedMs)

src/core/morse/calibration.ts  (NEW, pure)
  └─ calibrationResult(durationsMs: readonly number[]): number

SpellScreen.tsx
  ├─ creates MorseDecoder via useSignalInput's router (unchanged path) but now
  │  passes settings.typingSpeedMs through to useSignalInput, which forwards it
  │  to SignalRouterDeps.createMorseDecoder as initialUnitMs
  ├─ CalibrationView (NEW component, mounted conditionally)
  │  └─ captures raw key down/up durations directly from a dedicated
  │     calibration event path (bypassing the decoder) while open
  └─ keptSuggestions state (NEW) alongside existing `suggestions` memo

SettingsPanel.tsx
  ├─ Speed_Control (NEW: NumberField + 4 preset buttons)
  ├─ Calibrate_Button (NEW) → opens CalibrationView
  └─ replaces its private voiceschanged effect with useVoices()

use-signal-input.ts / signal-router.ts
  └─ SignalRouter gains a `calibrating` flag (set via a new method) that, when
     true, makes feed()/tick() skip the morse decoder, long-hold detector and
     scanner entirely for 'down'/'up' events, while still allowing the caller
     (SpellScreen/SettingsPanel calibration view) to observe raw SignalEvents
     through the existing onSignal callback already passed to useSignalInput

src/output/speech.ts
  └─ SpeechAdapter gains `subscribeVoicesChanged(listener): () => void`

src/app/use-voices.ts (NEW)
  └─ useVoices(speech, lang): { voices: VoiceInfo[]; noVoice: boolean }

public/favicon.svg (NEW)
index.html
  └─ <link rel="icon" type="image/svg+xml" href="%BASE_URL%favicon.svg" />
```

### Why calibration bypasses the decoder at the router level, not the sensor level

`useSignalInput` already hands every raw `SignalEvent` on the Spell screen to `onSignal` *before* calling `router.feed(event)` (see `use-signal-input.ts`, the `onEvent` callback passed to `attachSwitchInput`). Calibration can reuse that same `onSignal` channel to measure press durations without any new sensor wiring. The only gap is that `router.feed(event)` still runs afterward and would feed the same event into the Morse decoder, the long-hold detector and (on other screens) the scanner. Requirement 1.16 requires none of those to see calibration presses.

The simplest change that satisfies 1.16 without duplicating `attachSwitchInput` logic is to give `SignalRouter` a `setCalibrating(boolean)` method. While calibrating, `feed()` returns immediately before touching `longHoldDetector`, the decoder or the scanner. `tick()` also skips long-hold evaluation while calibrating, since a long calibration press must not trigger the Help alarm. This keeps calibration logic colocated with the one component (`SignalRouter`) that already decides per-screen routing, and keeps `src/sensors/switch.ts` (which has no notion of screens or modes) untouched.

`SpellScreen`'s own calibration view and `SettingsPanel`'s calibration view both start calibration by calling a `startCalibration()` / `endCalibration()` pair exposed from `useSignalInput` (new return value), which internally calls `routerRef.current?.setCalibrating(...)`. `useSignalInput` already holds `blocked` as a prop; `blocked` continues to gate the whole router as it does today (Settings panel being open already sets `blocked = true`, which independently stops the decoder — calibration started from the Settings panel relies on this existing `blocked` short-circuit, while calibration started from the Spell screen needs the new `setCalibrating` flag because the Spell screen is not "blocked" while calibration runs there).

### Typing speed wiring

`Settings.typingSpeedMs: number` is added next to the other decoder-tuning fields (`longHoldMs`, `settleMs`). `sanitiseSettings` clamps it with the existing `RANGES`/`clampNumber` pattern, rounded to an integer (requirement 1.3 requires whole milliseconds, so `clampNumber`'s result is additionally rounded with `Math.round`).

`useSignalInput` currently creates the `MorseDecoder` inside the effect that also attaches the switch sensor, keyed by `[twoSwitchMode, settleMs, keyRef]`. `typingSpeedMs` is read the same way `twoSwitchMode` is (`useAppStore((s) => s.settings.typingSpeedMs)`) and added to that effect's dependency array, so a speed change tears down and recreates the whole router — this already satisfies "replace the Morse_Decoder with a new one" (1.11) using the existing recreate-on-dependency-change pattern, with no new recreation mechanism needed. `createMorseDecoder` passes `initialUnitMs: useAppStore.getState().settings.typingSpeedMs` (read fresh, exactly like `twoSwitchMode` is read fresh inside the closure today).

Because the Composer lives in `SpellScreen` component state (`useState(() => new Composer())`), not inside the router effect, recreating the router/decoder never touches the Composer; the buffer is naturally unchanged (1.12) with no extra code.

### Calibration result (pure function)

```ts
// src/core/morse/calibration.ts
/** Implements speak-fixes R1.18, R1.25 */
export const SPEED_RANGE = { min: 60, max: 600 } as const;

/**
 * Median of the given durations, clamped to [60, 600] and rounded to a whole
 * millisecond. Accepts any non-empty array; odd length -> middle element,
 * even length -> average of the two middle elements.
 * Implements speak-fixes R1.18, R1.25
 */
export function calibrationResult(durationsMs: readonly number[]): number {
  const sorted = [...durationsMs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0 ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2 : sorted[mid] ?? 0;
  const clamped = Math.min(SPEED_RANGE.max, Math.max(SPEED_RANGE.min, median));
  return Math.round(clamped);
}
```

The calibration UI always calls this with exactly 5 durations (1.18), but the function itself is generic over any non-empty array, matching 1.25's wording ("takes an array of press durations").

### Calibration UI flow

A new `CalibrationView` component (used identically from `SettingsPanel` and `SpellScreen`) renders:

- the instruction text (`t(lang, 'calibration.instruction')`)
- an `aria-live="polite"` region (`Calibration_Announcer`) announcing progress and the result
- a visible, non-colour-only progress indicator ("2 of 5")
- a Cancel button (≥96px tall, `app-button` class)

It receives `onKeyDown`/`onKeyUp` durations through the same `onSignal` prop pattern already used by `SpellScreen` (so on the Spell screen it subscribes to `spellBus.onSignal`; the Settings panel's calibrate button opens the same `CalibrationView` but — since Settings is rendered while `blocked = true` — needs its own direct listener on the Telegraph key, reusing `attachSwitchInput` with a throwaway router-free handler, OR, more simply, the Settings panel's Calibrate_Button navigates focus to the always-mounted Telegraph key and calibration there also goes through `useSignalInput`'s `onSignal`, because `blocked` must become `false` while calibrating from Settings so the key keeps emitting events. Concretely: opening calibration from either entry point sets a shared `calibrating` boolean in `App.tsx` state; `blocked` is computed as `(settingsOpen && !calibrating) || help !== null || (...)`, so calibration overrides the Settings-open block only for the single purpose of feeding `onSignal`, while `setCalibrating(true)` on the router still prevents the Morse decoder/long-hold detector from seeing those same events (1.16). This reuses one mechanism for both entry points instead of two.

State machine (owned by `App.tsx`, passed down as a small `calibration` object: `{ active: boolean; presses: number[]; source: 'settings' | 'spell' } | null`):

| State | Entered by | Exited by | Effect |
|---|---|---|---|
| idle | initial / previous calibration ended | Calibrate_Button click | — |
| running | Calibrate_Button click | 5th press ends, or Escape, or Cancel click | `setCalibrating(true)` on router; `blocked` overridden as above |
| (ends) | — | — | `setCalibrating(false)`; on completion, `updateSettings({ typingSpeedMs: calibrationResult(presses) })`; focus returns to the Calibrate_Button that started it (ref captured at start) |

Press capture: `onSignal` handler appends `event.t - downAt` to `presses` on every `up` event while `running`, independent of duration (1.16), and announces `t(lang,'calibration.progress', {n: presses.length})` through the `aria-live` region's text content (simple string interpolation helper already pattern-matched by `t()`; see i18n section below for the key format used elsewhere in the codebase — since `t()` has no interpolation today, the component builds the string as `${t(lang,'calibration.progressPrefix')} ${presses.length} / 5` or the key stores a `{n}` placeholder replaced with `String.replace`). Given the existing `t()` signature takes no parameters, this design adds a tiny local `interpolate(template, vars)` helper in the component rather than changing `t()`'s signature, keeping `t()` itself untouched.

### Kept suggestions

`SpellScreen` currently computes `suggestions` as a `useMemo` over the *current* word and resets `selected` to 0 whenever the current word changes (`syncWord`). Kept suggestions need to survive exactly the transition that `syncWord` currently resets on (current word becomes `''` right after an auto space).

New state:

```ts
const [kept, setKept] = useState<{ words: string[]; selected: number } | null>(null);
```

In the `onTokens` handler, right before `composer.apply(token)` is called for a token that will complete a word, capture `currentSuggestions()` for the about-to-finish word. Concretely: when `composer.apply` returns a `word-completed` event, use `e.word` (not the live `currentWordOf(buffer)`, which has already advanced past the space) to compute `suggest(e.word, wordListFor(speechLanguage), vocabulary)` and store `{ words, selected: selectedRef.current }` as `kept`. This directly matches R2.1/R2.2: the Finished_Word's suggestion list, with the selection index carried over unchanged.

Any other token/event clears `kept`:
- `ACCEPT_SUGGESTION` and `NEXT_SUGGESTION` (`suggestion-accept`/`suggestion-next` Composer events) are the only ones that must *not* clear it — they consume it.
- Every other branch of `handleEvent`/`onTokens` (letter added, backspace via `BACKSPACE` command, speak, clear, help, unknown) clears `kept` before processing, satisfying R2.6.

`suggestion-accept` handling changes from "use `currentSuggestions()`" to: if `kept` is non-null, use `kept.words[kept.selected]` and call `composer.replaceCurrentWord` **after** temporarily restoring the finished word — but the buffer already contains `"<word> "` (word + trailing space) because the auto-space already ran. So acceptance must replace the word that precedes the trailing space, not the (empty) current word. The existing `Composer.replaceCurrentWord` replaces the text after the *last* space, which — when the buffer ends in a space — is the empty string after that trailing space, not the finished word. To satisfy R2.3 ("replace the Finished_Word... and leave exactly one space after it") without changing `Composer`'s pure contract, `SpellScreen` performs the replacement using the buffer directly: strip the trailing space, call `composer.replaceCurrentWord(acceptedWord)`, then re-apply a `space` token (mirroring the existing `suggestion-accept` code's own pattern of calling `composer.apply({ kind: 'space' })` after `replaceCurrentWord`). This is the same two-step sequence the current (non-kept) acceptance path already uses; kept-suggestion acceptance only changes *which* word and list is read.

`suggestion-next` handling, when `kept` is non-null, updates `kept.selected = (kept.selected + 1) % kept.words.length` instead of `selectedRef`.

The `aria-live="polite"` announcement for kept-suggestions appearing/disappearing (R2.9) reuses the existing `announce`-style local state pattern: a new `const [keptAnnounce, setKeptAnnounce] = useState('')` set to `t(lang,'suggest.kept.shown')` when `kept` transitions from `null` to non-null, and `t(lang,'suggest.kept.cleared')` on the reverse transition, rendered in a dedicated `<p aria-live="polite" className="visually-hidden">`.

`SuggestionList` itself needs no change: `SpellScreen` simply passes `kept ? kept.words : suggestions` and `kept ? kept.selected : selected` as its props, so the display logic (selection marker, `aria-current`, empty state) is shared without modification.

### Voices hook

`SpeechAdapter` gains one method so fakes can drive `voiceschanged` without a real `window.speechSynthesis`:

```ts
export interface SpeechAdapter {
  // ...existing members unchanged...
  /** Calls `listener` whenever the browser's voice list changes. Returns an unsubscribe function. */
  subscribeVoicesChanged(listener: () => void): () => void;
}
```

Decision: **adapter method, not a raw `window` event.** The alternative (dispatching a real `voiceschanged` `Event` on `window` from fakes) would force every test double to touch the DOM event system and would make `useVoices` depend on `window` directly, which conflicts with the project's adapter-at-the-edges rule (tech.md rule 4) and would make the hook untestable without `jsdom` event plumbing. An adapter method keeps `useVoices` adapter-agnostic: in production it is backed by `window.speechSynthesis.addEventListener('voiceschanged', ...)`; in tests, `Fake_Speech_Adapter` keeps its own `Set<() => void>` of listeners and a `fireVoicesChanged()` test helper that calls them directly — no real event dispatch needed.

```ts
// src/output/speech.ts — createBrowserSpeechAdapter
subscribeVoicesChanged: (listener) => {
  const synth = hasSynth ? window.speechSynthesis : null;
  if (!synth?.addEventListener) return () => undefined;
  synth.addEventListener('voiceschanged', listener);
  return () => synth.removeEventListener('voiceschanged', listener);
},
```

```ts
// src/app/use-voices.ts (NEW)
import { useEffect, useState } from 'react';
import type { SpeechAdapter, VoiceInfo } from '@/output/speech';

export interface VoicesState {
  readonly voices: readonly VoiceInfo[];
  readonly noVoice: boolean;
}

/** Implements speak-fixes R3.1, R3.2, R3.3, R3.8 */
export function useVoices(speech: SpeechAdapter, lang: string): VoicesState {
  const [, bump] = useState(0);
  useEffect(() => speech.subscribeVoicesChanged(() => bump((n) => n + 1)), [speech]);
  const voices = speech.voicesFor(lang);
  return { voices, noVoice: speech.isSupported() && voices.length === 0 };
}
```

Re-reading `voicesFor(lang)` on every render (rather than caching it in state) guarantees R3.8 (language change recomputes) for free, since `lang` is a hook input and any render with a new `lang` recomputes `voices` from the adapter directly — no separate effect or memo is needed, and there is no risk of stale cached voices.

`SpellScreen`, `YesNoScreen` and `PhraseBoard` replace their `speech.isSupported() && !speech.hasVoiceFor(speechLanguage)` expression with `const { noVoice } = useVoices(speech, speechLanguage)`. `SettingsPanel` replaces its private `voiceschanged` `useEffect` (lines ~157-163) with `useVoices(speech, settings.speechLanguage)` and uses the returned `voices` in place of `speech.voicesFor(settings.speechLanguage)`.

`Fake_Speech_Adapter` (shared test helper, extracted from the ad hoc fakes already duplicated across `SpellScreen.test.tsx`, `YesNoScreen.test.tsx`, `PhraseBoard.test.tsx`, `HelpAlarm.test.tsx`, `SettingsPanel.test.tsx`) exposes:

```ts
export function createFakeSpeechAdapter(initialVoices: VoiceInfo[] = []) {
  let voices = initialVoices;
  const listeners = new Set<() => void>();
  const adapter: SpeechAdapter = {
    // ...speak/cancel/isSupported/voicesFor/hasVoiceFor as today...
    subscribeVoicesChanged: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
  return {
    adapter,
    setVoices(next: VoiceInfo[]) { voices = next; },
    fireVoicesChanged() { for (const l of listeners) l(); },
  };
}
```

This lives at `src/app/test-fakes/speech.ts` (or inlined per-test-file if the team prefers not to add a shared test util; either way each existing test file's local fake gains `subscribeVoicesChanged` so it continues to satisfy the `SpeechAdapter` interface — this is a required, non-optional addition for every existing fake, since `SpeechAdapter` is widened).

### Favicon

`public/favicon.svg` is a self-contained SVG (`viewBox="0 0 16 16"`, no `<script>`, no external `href`/`xlink:href`, no `<image>`), drawing a simple candle body in `--color-panel`/`--color-accent` tones and a flame in `--color-candle`, using the literal hex values from `tokens.css` (`#1e1512` body, `#c9a227` trim, `#ffb347` flame — the five Seance_Palette values are `#120d0b`, `#1e1512`, `#f3e9d2`, `#c9a227`, `#ffb347`; the SVG uses only values drawn from this set). No `<animate>`/`<animateTransform>`/`<set>` elements and no CSS `@keyframes` inside a `<style>` block, satisfying R4.9.

`index.html` gets:

```html
<link rel="icon" type="image/svg+xml" href="%BASE_URL%favicon.svg" />
```

Vite replaces `%BASE_URL%` with the configured `base` (`/spirit-telegraph/` in production, `/` in dev) during both `vite dev` and `vite build`, so the built `dist/index.html` contains `href="/spirit-telegraph/favicon.svg"` and the file is served from `dist/favicon.svg` (Vite copies everything under `public/` to the build output root) without any plugin. This directly satisfies R4.5/R4.6 with no new dependency; `%BASE_URL%` is a built-in Vite HTML transform, not `import.meta.env.BASE_URL` (which only works inside JS/TS modules, not raw HTML).

**PWA precache note:** the steering docs (`tech.md`) call for `vite-plugin-pwa` precaching the app shell, but `package.json` and `vite.config.ts` show it is not installed or configured yet in this codebase. Adding `favicon.svg` does not require installing that plugin — it is a plain static asset served like any other file under `public/`. If/when `vite-plugin-pwa` is introduced in a later spec, `favicon.svg` should be added to its `includeAssets` (or it will be picked up automatically if the plugin globs `public/**` by default); this design only adds the file and the `<link>` tag and leaves PWA configuration out of scope, since requirements.md does not mention a service worker and no such dependency exists today.

## Data Models

```ts
// storage-adapter.ts — Settings gains one field
export interface Settings {
  // ...existing fields...
  typingSpeedMs: number; // whole ms, [60, 600], default 150
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  // ...existing...
  typingSpeedMs: 150,
};

export const SPEED_PRESETS = {
  fast: 100,
  normal: 150,
  slow: 250,
  verySlow: 400,
} as const satisfies Record<string, number>;
```

`sanitiseSettings` adds `typingSpeedMs` to the `RANGES` table pattern, but since `RANGES`-based `clampNumber` doesn't round, `sanitiseSettings` wraps it: `typingSpeedMs: Math.round(range('typingSpeedMs'))` after adding `typingSpeedMs: [60, 600]` to `RANGES`.

```ts
// App.tsx — new local calibration state (not persisted)
interface CalibrationState {
  readonly source: 'settings' | 'spell';
  readonly returnFocusRef: RefObject<HTMLButtonElement | null>;
  readonly presses: number[]; // durations in ms, grows to length 5 then calibration ends
}
```

```ts
// SpellScreen.tsx — new local kept-suggestions state
interface KeptSuggestions {
  readonly words: string[];
  readonly selected: number;
}
```

## Components and Interfaces

| Component / module | Change |
|---|---|
| `src/core/morse/calibration.ts` | **New.** `calibrationResult`, `SPEED_RANGE`. Pure, no DOM. |
| `src/app/storage-adapter.ts` | Add `typingSpeedMs` to `Settings`, `DEFAULT_SETTINGS`, `RANGES`, `sanitiseSettings`. |
| `src/app/use-signal-input.ts` | Depend on `typingSpeedMs`; forward as `initialUnitMs`; expose `startCalibration`/`endCalibration` that call `router.setCalibrating`. |
| `src/app/signal-router.ts` | Add `calibrating` flag + `setCalibrating(boolean)`; `feed`/`tick` short-circuit while calibrating (still record `lastT` for `onScreenChange`'s release-on-switch). |
| `src/app/CalibrationView.tsx` | **New.** Renders instruction, progress, `aria-live` announcer, Cancel button; owns the press-duration array via an `onSignal` subscription; calls `onComplete(durations)` / `onCancel()`. |
| `src/app/SettingsPanel.tsx` | Add Speed_Control (`NumberField` reuse) + 4 preset buttons + Calibrate_Button; replace private `voiceschanged` effect with `useVoices`. |
| `src/app/SpellScreen.tsx` | Add Calibrate_Button; add `kept` state and the branching described above; replace `noVoice` computation with `useVoices`. |
| `src/app/App.tsx` | Own the single `CalibrationState`; compute `blocked` to allow calibration-time signal flow as described; mount `CalibrationView` when calibration is active. |
| `src/output/speech.ts` | Add `subscribeVoicesChanged` to `SpeechAdapter`, implemented for the browser adapter and the generic `createSpeechAdapter`. |
| `src/app/use-voices.ts` | **New.** `useVoices(speech, lang)`. |
| `src/app/SuggestionList.tsx` | No change (consumes whichever list/selection `SpellScreen` passes). |
| `src/core/composer/composer.ts` | No change; `SpellScreen` sequences existing public methods differently. |
| `public/favicon.svg` | **New** static asset. |
| `index.html` | Add the `<link rel="icon">` tag. |
| `src/i18n/en.json`, `src/i18n/ro.json` | New keys (see below). |

### New i18n keys

| Key | English | Romanian |
|---|---|---|
| `settings.typingSpeed` | Dot length (ms) | Lungimea punctului (ms) |
| `settings.speedPreset.fast` | Fast (100 ms) | Rapid (100 ms) |
| `settings.speedPreset.normal` | Normal (150 ms) | Normal (150 ms) |
| `settings.speedPreset.slow` | Slow (250 ms) | Lent (250 ms) |
| `settings.speedPreset.verySlow` | Very slow (400 ms) | Foarte lent (400 ms) |
| `settings.speedPreset.current` | Current preset: {0} | Presetare curentă: {0} |
| `calibration.open` | Calibrate my speed | Calibrează-mi viteza |
| `calibration.instruction` | Press the key 5 times at the speed you want to use | Apasă tasta de 5 ori în ritmul pe care vrei să-l folosești |
| `calibration.progressPrefix` | Presses received | Apăsări primite |
| `calibration.result` | Your dot is {0} ms | Punctul tău este de {0} ms |
| `calibration.cancel` | Cancel calibration | Anulează calibrarea |
| `suggest.kept.shown` | Suggestions for the last word are still available | Sugestiile pentru ultimul cuvânt sunt încă disponibile |
| `suggest.kept.cleared` | Suggestions for the last word are no longer available | Sugestiile pentru ultimul cuvânt nu mai sunt disponibile |
| `notice.voice` (existing) | *(unchanged; reused by `useVoices` consumers)* | |

Keys that embed a value (`calibration.result`, `settings.speedPreset.current`) use a `{0}` placeholder and a small local `interpolate(template, value)` helper (`template.replace('{0}', String(value))`) inside the consuming component, since `t()` itself takes no arguments beyond `key` today and this design does not change its signature (keeping every other call site untouched). An example test (R6.4) verifies the interpolated Romanian string contains both the fixed Romanian text and the numeric value.

## Error Handling

- **Out-of-range/non-numeric `typingSpeedMs` from storage:** handled entirely by `sanitiseSettings`, which already runs for every load (R1.3, R1.9); no new error path.
- **Calibration with a zero-length or pathological duration array:** `calibrationResult` only runs with exactly 5 collected presses in the UI flow, but the pure function itself is defined for any non-empty array; an empty array is not a reachable input from the UI (the "5th press" trigger guarantees length 5), so no explicit empty-array error handling is added — the function is simply not called with one.
- **`subscribeVoicesChanged` on an unsupported browser:** mirrors the existing `isSupported()`/`hasVoiceFor` pattern — returns a no-op unsubscribe function rather than throwing, consistent with how `createBrowserSpeechAdapter` already degrades gracefully when `speechSynthesis` is absent.
- **Kept-suggestions acceptance when the word list changes between the auto-space and ACCEPT_SUGGESTION** (e.g., language setting changed mid-pause): `kept.words` is a snapshot taken at auto-space time, so acceptance always uses that snapshot, not a freshly recomputed list — this is required by R2.1 ("keep the Suggestion_List computed for the Finished_Word") and avoids a mismatch between what was displayed and what gets inserted.
- **Favicon build/serve failures:** no new error handling; a missing or malformed file is caught by the required tests (file existence, `index.html` content, Playwright 200-status check) rather than at runtime.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Typing speed sanitisation always yields a valid in-range integer

For any raw settings value (including non-numbers, `NaN`, `Infinity`, negative numbers, decimals, and numbers outside [60, 600]), `sanitiseSettings` SHALL produce a `typingSpeedMs` that is an integer within [60, 600]; and for any value that is already an integer within [60, 600], the result SHALL equal that value unchanged.

**Validates: Requirements 1.3, 1.9**

### Property 2: Speed preset activation sets the exact preset value

For any of the four `SPEED_PRESETS` entries, updating the store's `typingSpeedMs` to that preset's value SHALL result in `settings.typingSpeedMs` equal to exactly that value.

**Validates: Requirements 1.5**

### Property 3: Typing speed persists through a save/load round trip

For any integer `typingSpeedMs` within [60, 600], saving the settings through the Storage_Adapter and then loading them SHALL return the same `typingSpeedMs`.

**Validates: Requirements 1.7, 1.8**

### Property 4: Replacing the Morse decoder never changes the Composer buffer

For any non-empty Composer buffer and any pair of typing speeds, recreating the Morse decoder with the new `initialUnitMs` SHALL leave `composer.buffer` exactly as it was before the recreation.

**Validates: Requirements 1.12**

### Property 5: Decoding reflects the current typing speed, not a stale one

For any two distinct typing speeds A and B within [60, 600], decoding a timeline built at speed B's dot length through a decoder created with `initialUnitMs = A` and then replaced with a decoder created with `initialUnitMs = B` SHALL decode the same as a decoder created directly with `initialUnitMs = B` on that timeline.

**Validates: Requirements 1.10, 1.11**

### Property 6: Calibration presses never reach the decoder, long-hold detector or scanner

For any sequence of up to 5 press durations (each from 0 ms to a value larger than `longHoldMs`), feeding them as `down`/`up` events to a `SignalRouter` with `setCalibrating(true)` SHALL produce no Morse tokens, no long-hold trigger and no scanner activity, regardless of duration.

**Validates: Requirements 1.16**

### Property 7: Calibration result is the clamped median of the durations

For any array of exactly 5 press durations in milliseconds (each a finite non-negative number), `calibrationResult` SHALL return the integer nearest to the median of those 5 durations, clamped to [60, 600]; this SHALL match a reference model that sorts the array and clamps/rounds the middle element.

**Validates: Requirements 1.18, 1.25, 1.28**

### Property 8: Calibration result always lands in the speed range

For any non-empty array of press durations, including durations far outside [60, 600] in either direction, `calibrationResult` SHALL return a whole number within [60, 600].

**Validates: Requirements 1.25**

### Property 9: Completing a calibration sets the store's typing speed to the computed result

For any 5 press durations, ending a running calibration after the 5th press SHALL set `settings.typingSpeedMs` to exactly `calibrationResult(durations)`.

**Validates: Requirements 1.19**

### Property 10: The calibration announcement always names the computed result

For any 5 press durations, the text announced when calibration completes SHALL contain the decimal digits of `calibrationResult(durations)`.

**Validates: Requirements 1.20**

### Property 11: Morse decoding tolerates jitter at any typing speed in range

For any typing speed within [60, 600] and any timeline for "HELLO WORLD" whose press and gap durations each deviate from the exact 1:3:7 ratio by at most 10 percent, a Morse decoder created with that typing speed as `initialUnitMs` SHALL decode the message "HELLO WORLD".

**Validates: Requirements 1.27**

### Property 12: An auto-space keeps the finished word's suggestions as Kept_Suggestions

For any word and any selected index within that word's suggestion list, completing the word with an automatic (decoder-driven) space SHALL set the Kept_Suggestions to exactly the suggestion list computed for that word, with the same selected index.

**Validates: Requirements 2.1, 2.2**

### Property 13: Accepting a kept suggestion replaces the finished word and leaves one trailing space

For any buffer ending in "`<word>` " produced by an auto-space, and any Kept_Suggestions list containing a suggestion at the selected index, issuing ACCEPT_SUGGESTION SHALL result in a buffer equal to the text before `<word>` followed by the selected suggestion followed by exactly one space, and SHALL record that suggestion in the Personal_Vocabulary.

**Validates: Requirements 2.3, 2.4**

### Property 14: Next-suggestion wraps within the kept list

For any Kept_Suggestions list of length n ≥ 1 and any current selected index in [0, n), issuing NEXT_SUGGESTION SHALL move the selected index to `(index + 1) mod n`.

**Validates: Requirements 2.5**

### Property 15: Any symbol other than the two suggestion commands clears Kept_Suggestions

For any Decoded_Symbol that is not ACCEPT_SUGGESTION and not NEXT_SUGGESTION, delivering it while Kept_Suggestions exist SHALL clear the Kept_Suggestions.

**Validates: Requirements 2.6**

### Property 16: Accepting with nothing to accept leaves the draft unchanged

For any buffer state where both the current suggestion list and the Kept_Suggestions are empty, issuing ACCEPT_SUGGESTION SHALL leave `composer.buffer` exactly as it was.

**Validates: Requirements 2.8**

### Property 17: The voices hook always reflects the adapter's current voice list and language

For any sequence of adapter voice-list changes (each announced through `subscribeVoicesChanged`) and any selected language, `useVoices(speech, lang)` SHALL return `voices` equal to `speech.voicesFor(lang)` and `noVoice` equal to `speech.isSupported() && voices.length === 0`, evaluated against the adapter's state at the time of the most recent render.

**Validates: Requirements 3.1, 3.2, 3.8**

### Property 18: The key set of the English and Romanian locale files is identical

For every key present in `en.json`, that same key SHALL be present in `ro.json`, and for every key present in `ro.json`, that same key SHALL be present in `en.json`.

**Validates: Requirements 6.2, 6.5**

## Testing Strategy

### Unit tests (examples and edge cases)

- `storage-adapter.test.ts`: default `typingSpeedMs` is 150; a few concrete out-of-range/non-numeric inputs (`-5`, `1000`, `"150"`, `NaN`, `undefined`) sanitise to the documented edge values (complements Property 1 with human-readable fixtures).
- `calibration.test.ts`: `calibrationResult([100,100,100,100,100]) === 100`; an even split of 4 vs 5 values is handled (though the UI always calls with 5); explicit clamping examples at both ends of the range.
- `morse-decoder.test.ts` (extend existing file): the five enumerated exact-timeline cases at 80/120/180/250/400 ms dot length decode "HELLO WORLD" (R1.26).
- `SettingsPanel.test.tsx`: Speed_Control shows the current value and the matching preset label; activating each of the 4 presets sets the expected value; Calibrate_Button opens `CalibrationView`; Escape and Cancel both leave `typingSpeedMs` unchanged and return focus to the Calibrate_Button.
- `SpellScreen.test.tsx`: Calibrate_Button is present and reachable in tab order after the Telegraph key and before the Suggestion_List (R5.10); "HI" + auto-space + ACCEPT_SUGGESTION leaves the draft as the accepted suggestion plus one space (R2.10); NEXT_SUGGESTION after an auto-space moves the kept selection, and a BACKSPACE command clears the kept suggestions (R2.11); the kept-suggestions `aria-live` region announces show/hide text in both locales.
- `use-voices.test.tsx` (new): initial empty voice list reports `noVoice: true`; `fireVoicesChanged()` after adding a matching voice flips `noVoice` to `false` and updates `voices`; unmounting the consuming component and then calling `fireVoicesChanged()` causes no further state updates (assert via the fake's listener `Set` size dropping to 0 after unmount).
- `SpellScreen.test.tsx` / `YesNoScreen.test.tsx` / `PhraseBoard.test.tsx`: each shows the Voice_Notice with no matching voice and removes it after `fireVoicesChanged()` adds one (R3.11).
- `favicon` checks: a plain Vitest file-content test parses `public/favicon.svg` and asserts it has a `viewBox`, contains no `<script`, `<image`, `<animate`, `xlink:href="http`, or `href="http`, and that every `fill`/`stop-color`/`stroke` hex value found is one of the 5 Seance_Palette values; a second test parses `index.html` for a `<link rel="icon" type="image/svg+xml" href="%BASE_URL%favicon.svg">`.
- `tests/e2e/favicon.spec.ts` (Playwright, new): after `npm run build`, the built `dist/index.html` references `/spirit-telegraph/favicon.svg`; a request to that path against the preview server returns HTTP 200 (R4.6, R4.7).
- i18n key-set test (extend existing locale test if present, or add one): `Object.keys(en)` and `Object.keys(ro)` are equal as sets — this single test already satisfies Property 18, so it is listed here as the concrete test for that property rather than a separate fast-check generator (the domain is one fixed pair of files, not an infinite input space).

### Property-based tests (fast-check, 100+ runs each, seed printed on failure)

| Test file | Property |
|---|---|
| `src/app/storage-adapter.property.test.ts` | Property 1 |
| `src/app/store.property.test.ts` | Properties 2, 3, 9 |
| `src/app/SpellScreen.property.test.tsx` or `src/app/signal-router.property.test.ts` | Properties 4, 5, 6 |
| `src/core/morse/calibration.property.test.ts` | Properties 7, 8 |
| `src/app/CalibrationView.property.test.tsx` or `App.property.test.tsx` | Property 10 |
| `src/core/morse/morse-decoder.property.test.ts` (extend existing file) | Property 11 |
| `src/core/composer/composer.property.test.ts` and/or `src/app/SpellScreen.property.test.tsx` | Properties 12, 13, 14, 15, 16 |
| `src/app/use-voices.property.test.tsx` | Property 17 |

Each property test tags its `it`/`test` title with **Feature: speak-fixes, Property N: \<title\>** and keeps iteration counts in the 100-200 range with execution under 2 seconds, per the project's testing rules. All generators build on existing fast-check patterns already used elsewhere in the codebase (e.g. `morse-decoder.property.test.ts`'s jitter generator is reused/extended for Property 11; `suggestion-engine` property tests' word/prefix generators are reused for Properties 12-16).

### New dependencies

None. The feature is implemented entirely with the existing stack: React, Zustand, `fast-check`, Vitest, Testing Library and Playwright, plus one new small pure module and one new hook, all in TypeScript with no new runtime library.
