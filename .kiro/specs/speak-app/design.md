# Design Document: speak-app

## Overview

`speak-app` is the React + Vite shell that wires the existing, pure `src/core` library (Morse decoder, Yes/No decoder, Composer, command table) to real browser input (keyboard and pointer), real output (speech, Web Audio, vibration) and a tabbed UI. No new decoding or encoding logic is written here: this spec only adds sensors, adapters, screens, a store and persistence.

Scope is two days of work. To hit that:
- Only switch input (keyboard + on-screen key) is wired. Blink and knock sensors, tap-code input and the trainer are out of scope (per requirements.md Introduction).
- Three screens (Spell, Yes/No, Phrases), one settings panel, one Help alarm overlay.
- Word suggestion uses a small bundled word list and a minimal pure module; no ML, no server lookups.
- PWA/offline packaging is out of scope for this spec (noted in requirements.md); the CI/build/deploy requirement (13) still applies to the plain static build.

## Architecture

```mermaid
flowchart LR
    subgraph Sensors["src/sensors"]
        SW["switch.ts\n(keyboard + pointer adapter)"]
    end
    subgraph App["src/app"]
        ROUTER["SignalRouter"]
        LHD["LongHoldDetector"]
        STORE["useStore (Zustand)"]
        SCREENS["Spell / YesNo / Phrases screens"]
    end
    subgraph Core["src/core (pure, reused as-is)"]
        MD["MorseDecoder"]
        YD["YesNoDecoder"]
        CMP["Composer"]
    end
    subgraph Output["src/output"]
        SPEECH["speech.ts"]
        SOUND["sounder.ts"]
        ALARM["alarm.ts (bell)"]
    end

    SW -- SignalEvent --> ROUTER
    ROUTER -- SignalEvent --> LHD
    ROUTER -- SignalEvent (Spell active) --> MD
    ROUTER -- SignalEvent (Yes/No active) --> YD
    MD -- Token --> CMP
    CMP -- ComposerEvent --> SCREENS
    YD -- AnswerToken --> SCREENS
    LHD -- long-hold --> SCREENS
    SCREENS --> SPEECH
    SCREENS --> SOUND
    SCREENS --> ALARM
    STORE <--> SCREENS
```

### Why a separate `LongHoldDetector` instead of relying on `MorseDecoder`'s internal long-hold

`MorseDecoder.tick()` already emits a `{ kind: 'command', name: 'HELP' }` token once a held press reaches `this.timing.thresholds.longHoldMs` (signal-core R4, `morse-decoder.ts` state `PRESSING` → `HELP_FIRED`). That threshold is adaptive (`Math.max(3000, 3 * dashMean)`, see `adaptive-timing.ts`) and only exists while a `MorseDecoder` instance is alive, i.e. only on the Spell screen.

Requirement 9.1 requires Help on **any** Screen (Spell, Yes/No, Phrases), and requirement 2's Long_Hold_Time must be user-configurable between 1500 ms and 10000 ms — a fixed, non-adaptive number chosen by the caregiver, independent of Morse timing calibration. The decoder's adaptive `longHoldMs` cannot serve this because:
1. It does not exist on the Yes/No or Phrases screen (no `MorseDecoder` runs there).
2. It is derived from learned dash length, not the user's `Long_Hold_Time` setting, so it cannot be set to e.g. 1500 ms by a caregiver without corrupting Morse timing.

The app therefore adds a small, pure, decoder-independent `LongHoldDetector` (`src/core/commands/long-hold-detector.ts` — pure, so it is unit/property-testable like the rest of `src/core`) that watches raw `down`/`up` `SignalEvent`s and reports a long hold once held for the configured `Long_Hold_Time`, on every screen, via the same `feed`/`tick` shape as the other decoders. On the Spell screen this runs *in addition to* the `MorseDecoder`; both are fed every event (Signal_Router requirement 4.6). The `MorseDecoder`'s own internal HELP token (via long hold or via the `...---...` SOS pattern, requirement 9.2) remains a second, Spell-screen-only way to reach Help; `LongHoldDetector` is the one authoritative, cross-screen path required by 9.1. The app's HELP-opening logic treats either source as "open the Help_Alarm" — opening an already-open alarm is a no-op.

This keeps `MorseDecoder` and its adaptive timing completely unmodified (no signal-core changes), satisfies R9.1 on all screens, and keeps the Long_Hold_Time setting meaningful and independent of Morse calibration.

## Components and Interfaces

### `src/sensors/switch.ts`
```ts
export interface SwitchInputOptions {
  readonly twoSwitchMode: boolean;
  readonly onEvent: (event: SignalEvent) => void;
}
export function attachSwitchInput(target: Window, options: SwitchInputOptions): () => void; // returns detach
```
Listens for `keydown`/`keyup` (Space, Enter, and J/K when `twoSwitchMode`), filters `repeat` and focused-element cases (R3.3, R3.6), and for pointer/touch press on the Telegraph_Key element (passed separately, see `TelegraphKey` component). Also listens for `window.blur` to emit a synthetic `up` (R3.9).

**Telegraph_Key and default activation (R3.6, R3.11).** Space/Enter on a button, tab or text field is left to that element, except when the focused element is the Telegraph_Key. For Space/Enter `keydown` and `keyup` on the Telegraph_Key, the adapter calls `preventDefault()` so the underlying `<button>` never fires a `click`. Every Screen (Spell, Yes/No, Phrases) renders its own `TelegraphKey` (at least 96 px tall, R5.10, R10.15).

**Clock (R3.10, R4.4).** One time base serves both events and ticks. `src/sensors/clock.ts` exports `eventMs(e: Event): number` = `Math.round(e.timeStamp)` and `nowMs(): number` = `Math.round(performance.now())`. `event.timeStamp` and `performance.now()` share the same origin in browsers, so `SignalEvent.t` and `tick(nowMs)` are comparable. Synthetic events (window blur `up`, screen change) use `nowMs()`. `Date.now()` is used only at the UI edge for history timestamps (`atMs`), never in `src/core`.

### `src/app/signal-router.ts`
```ts
export interface SignalRouterDeps {
  readonly morseDecoder: MorseDecoder;
  readonly yesNoDecoder: YesNoDecoder;
  readonly longHoldDetector: LongHoldDetector;
  readonly scanner: Scanner; // Phrases screen only consumes 'down'
  readonly getActiveScreen: () => 'spell' | 'yesno' | 'phrases';
  readonly isBlocked: () => boolean; // Settings panel or Help alarm open (R2.5, R9.12)
}
export class SignalRouter {
  feed(event: SignalEvent): void;
  tick(nowMs: number): void; // nowMs = clock.nowMs(); called by a single interval loop at least every 50 ms (R4.4)
  onScreenChange(): void; // discards partial state (R4.5)
}
```
Pure routing logic with injected decoders, testable with fakes; no DOM access itself (keeps with "adapters at the edges"). On every `tick` and on every Screen/setting change the router sets the detector threshold with `effectiveHoldThreshold` (see below).

**Focus management (R4.7, R8.10, R10.15).** A `useFocusTelegraphKey(screen)` hook moves focus to the active Screen's Telegraph_Key when a Screen becomes active (tab change, Caregiver_View close, dialog close). On the Yes/No Screen, Enter in the question field moves focus to the Telegraph_Key and that Enter is routed to no decoder (the Enter `keydown` target is a text field, so R3.6 already suppresses it; the `keyup` that follows lands on the Telegraph_Key and is ignored because no matching `down` was emitted, R3.2). Typing in the question field never reaches a decoder (R8.7).

### `src/core/commands/long-hold-detector.ts` (new, pure)
```ts
export interface LongHoldDetectorConfig {
  readonly longHoldMs: number; // 1500-10000, validated like other decoder configs
}
export class LongHoldDetector {
  constructor(config: LongHoldDetectorConfig);
  setLongHoldMs(ms: number): void; // router updates the effective threshold; takes effect for the current and later presses
  feed(event: SignalEvent): void;
  tick(nowMs: number): boolean; // true once per qualifying hold, then quiet until next press
}

/** Implements speak-app R9.1, R9.16 */
export function effectiveHoldThreshold(
  screen: 'spell' | 'yesno' | 'phrases',
  longHoldTimeMs: number,      // user setting, 1500-10000
  morseLongHoldMs: number,     // current MorseDecoder thresholds.longHoldMs (adaptive)
): number; // spell: Math.max(longHoldTimeMs, morseLongHoldMs); others: longHoldTimeMs
```
Mirrors the `feed`/`tick` shape of `MorseDecoder`/`YesNoDecoder` (tech.md rule 3) so the router treats all three uniformly. The 1500-10000 range applies to the user setting; the detector itself accepts any positive finite value, because the effective Spell threshold can exceed 10000 ms for a very slow user.

**Spell-screen threshold (R9.16).** A dash of a slow user can be longer than the default 3000 ms. On the Spell Screen the router therefore sets the detector to `max(Long_Hold_Time, MorseDecoder current longHoldMs)`, so the detector never fires before the decoder's own HELP threshold and a long dash does not open the alarm. On the Yes/No and Phrases Screens the threshold is exactly `Long_Hold_Time`.

### `src/app/screens/SpellScreen.tsx`, `YesNoScreen.tsx`, `PhraseBoard.tsx`
Each owns its zone of the three-zone layout (design.md Layout) and reads/writes the Zustand store. `SpellScreen` renders `TickerTape`, `Candle`, `MessageDisplay`, `SuggestionList`, `CheatSheet` toggle, Caregiver_View toggle. `YesNoScreen` renders the question field, Telegraph_Key, big YES/NO, `AnswerHistory`. `PhraseBoard` renders the 9-item scannable list and the edit form.

### `src/app/HelpAlarm.tsx`
Full-screen overlay; opened by either `LongHoldDetector` hold or a `help-requested` `ComposerEvent`. Pulsing border capped at 2 Hz via a CSS animation gated by `prefers-reduced-motion`; closes on "I'm here" or a 2000 ms press (separate, fixed, non-configurable dismiss timer: R9.9/9.11 use a literal 2000 ms, not `Long_Hold_Time`).

**Dismissal only by a new press (R9.9, R9.11).** The press that opened the alarm is still held when the overlay appears, so it must not count toward dismissal. The overlay keeps `pressStartedAfterOpen: boolean`, set to `false` on open. On a `down` event it sets `pressStartedAfterOpen = true` and records `downAt`; on `up` it clears both. On `tick`, if `pressStartedAfterOpen` and `now - downAt >= 2000`, the alarm closes. An `up` or presses under 2000 ms are ignored. Events never reach decoders or the Scanner while the alarm is open (R9.12). On close, partial decoder state is discarded and focus returns to the previously focused element (R9.13).

**Speech (R9.8).** Opening speaks "Help needed" once through the Speech_Adapter.

### `src/output/speech.ts`, `sounder.ts`, `alarm.ts`
Thin adapters wrapping `speechSynthesis`, `AudioContext` (sounder clicks + bell tone), and `navigator.vibrate`, each behind a small interface so Playwright/unit tests can fake them (tech.md "Adapters at the edges").

### `src/core/prediction/suggestion-engine.ts` (new, pure)
```ts
export interface VocabEntry { readonly word: string; readonly useCount: number }
export function suggest(
  prefix: string,
  wordList: readonly string[], // frequency-ordered
  personalVocab: readonly VocabEntry[],
  limit = 3,
): string[];
export function foldDiacritics(word: string): string; // ă/â/î/ș/ț/ş/ţ -> ascii, lowercase
```
Deterministic, no DOM/timers/randomness (R11.18).

### `Composer.replaceCurrentWord` (change to existing `src/core/composer/composer.ts`)
```ts
/** Implements speak-app R11.19, R11.20 */
replaceCurrentWord(word: string): void;
```
Pure method. "Last word" is the text after the last space of the buffer (the whole buffer if it has no space; the empty tail if the buffer ends in a space). It replaces only that tail with `word`; every character before it stays identical. The app passes the selected suggestion in upper case (the Composer buffer is upper case) and then appends a space with the existing SPACE operation (R11.13).

### Yes/No speech (R8.3, R8.4)
`YesNoScreen` speaks the answer in the speech language through a small lookup `{ en: { yes: 'Yes', no: 'No' }, 'ro-RO': { yes: 'Da', no: 'Nu' } }` kept in `src/i18n` with the other strings. The shown word (YES/NO) follows the UI language.

### `src/app/store.ts` (Zustand)
Holds `settings` (theme, language, speechLanguage, voiceURI, rate, longHoldMs, settleMs, scanIntervalMs, sounderOn, vibrationOn, alarmVolume, twoSwitchMode, largeText), `phrases`, `draft`, `personalVocabulary`, `messageHistory`. Persists through `src/app/storage-adapter.ts` (localStorage, namespaced `spirit-telegraph.*`, try/catch per R12.5).

## Data Models

```ts
// src/app/store.ts
interface Settings {
  theme: 'seance' | 'daylight' | 'auto';
  uiLanguage: 'en' | 'ro';
  speechLanguage: 'en' | 'ro-RO';
  voiceURI: string | null;
  rate: number;            // 0.5-2.0
  longHoldMs: number;      // 1500-10000, default 3000 — feeds LongHoldDetector, NOT MorseDecoder
  settleMs: number;        // 500-10000, default 1500 — feeds YesNoDecoder
  scanIntervalMs: number;  // 500-10000, default 2000
  sounderOn: boolean;
  vibrationOn: boolean;
  alarmVolume: number;     // 0-1
  twoSwitchMode: boolean;
  largeText: boolean;
}

interface Phrase { en: string; ro: string }

interface HistoryEntry { text: string; atMs: number }     // epoch ms, Date.now() at the UI edge only
interface AnswerEntry { question: string; answer: 'yes' | 'no'; atMs: number }

interface PersistedState {
  settings: Settings;
  phrases: Phrase[];       // length 9
  draft: string;
  personalVocabulary: VocabEntry[];
  messageHistory: HistoryEntry[]; // max 50, R12.4
}
```

All decoder/composer/suggestion types (`SignalEvent`, `Token`, `ComposerEvent`, `Thresholds`, `AnswerToken`) are imported from `src/core` unchanged (`src/core/index.ts`).

## Correctness Properties

PBT applies only to the new pure code added by this spec: `suggestion-engine.ts`, `long-hold-detector.ts` (including `effectiveHoldThreshold`) and `Composer.replaceCurrentWord`. Everything else in this spec is UI wiring, adapters and persistence glue (React rendering, DOM events, localStorage, speechSynthesis) — example-based and integration/E2E tests fit those better than property tests (see Testing Strategy).

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Suggestions only match the prefix's folded form

For any prefix, word list and personal vocabulary, every word returned by `suggest` has a folded form that starts with the folded form of the prefix.

**Validates: Requirements 11.2**

### Property 2: Suggestions are deduplicated by folded form and spelling

For any prefix, word list and personal vocabulary, no two words in the result returned by `suggest` share both the same folded form and the same spelling.

**Validates: Requirements 11.3**

### Property 3: Empty prefix yields no suggestions

For any word list and personal vocabulary, calling `suggest` with an empty (or whitespace-only) prefix returns an empty array.

**Validates: Requirements 11.4**

### Property 4: Diacritics are preserved, cedillas are normalised

For any word containing a comma-below Romanian diacritic (ă, â, î, ș, ț) or its cedilla variant (ş, ţ), `suggest` never strips the diacritic from a returned word, and any cedilla form present in the inputs is normalised to its comma-below form before matching or returning.

**Validates: Requirements 11.5, 11.6**

### Property 5: Higher use count ranks first within the same source

For any two personal-vocabulary entries that both match a given prefix, the entry with the higher use count appears before the entry with the lower use count in the result of `suggest`.

**Validates: Requirements 11.7**

### Property 6: Suggestions are deterministic

For any prefix, word list and personal vocabulary, calling `suggest` twice with the same arguments returns the same array, in the same order.

**Validates: Requirements 11.9**

### Property 7: Long hold fires once per qualifying press, at the configured threshold

For any `longHoldMs` in [1500, 10000] and any held `down` event, `LongHoldDetector.tick(now)` returns `true` for the first `tick` at or after `downAt + longHoldMs` and `false` for every `tick` before that time; it returns `true` at most once per press regardless of how many further `tick` calls occur while still held.

**Validates: Requirements 9.1**

### Property 8: Spell threshold is the larger of the setting and the decoder threshold

For any `longHoldTimeMs` in [1500, 10000] and any positive `morseLongHoldMs`, `effectiveHoldThreshold('spell', longHoldTimeMs, morseLongHoldMs)` equals `max(longHoldTimeMs, morseLongHoldMs)`, and `effectiveHoldThreshold` for `'yesno'` and `'phrases'` equals `longHoldTimeMs`.

**Validates: Requirements 9.1, 9.16**

### Property 9: replaceCurrentWord changes only the last word

For any buffer and any word, after `replaceCurrentWord(word)` the buffer equals the original text up to and including its last space (or the empty string if it had none) followed by `word`; in particular every character before the last word is identical.

**Validates: Requirements 11.19, 11.20**

## Error Handling

- **`localStorage` unavailable or throws:** `storage-adapter.ts` catches read/write errors, returns defaults, and the store sets a `persistenceDegraded` flag the UI shows as a plain-text notice (R12.5). This mirrors `src/core`'s existing style of returning safe defaults rather than throwing.
- **Invalid/corrupt saved JSON:** `storage-adapter.ts` validates shape per key (a small hand-written guard per key, no schema library needed for this size) and falls back to defaults for that key only, leaving sibling keys intact (R12.6).
- **No `speechSynthesis` voice for the selected language:** `speech.ts` exposes `hasVoiceFor(lang)`; screens show the Voice_Notice and speech falls back to the default voice (R7.4).
- **`speechSynthesis` absent entirely:** `speech.ts`'s `isSupported()` guards every call; UI shows a plain-text notice and continues to work without audio (R7.5).
- **`AudioContext` blocked (autoplay policy) during Help:** `alarm.ts`'s `playBell()` rejection is caught; the visual alarm still opens and the next user input (any `SignalEvent` or UI click) retries resuming the `AudioContext` (R9.14).
- **`navigator.vibrate` absent:** feature-detected; vibration calls are simply skipped (R5.9, R9.6 "where supported").
- **Empty Composer buffer on SPEAK:** handled already by `Composer` returning `speak-requested` with `text: ''`; the app checks for empty/whitespace and shows "Nothing to say yet" instead of calling `speech.ts` (R6.4).
- **Settings out-of-range values from corrupt storage:** clamped to the documented range (same validation ranges the decoders already enforce, e.g. `settleMs` 500–10000) before being passed into `YesNoDecoder`/`LongHoldDetector` constructors, so a bad persisted value cannot throw a `RangeError` at startup.

## Testing Strategy

**Unit tests** (Vitest):
- `switch.ts`: keydown/keyup → SignalEvent mapping, `repeat` filtering, focused-element passthrough, window-blur-emits-up, two-switch J/K mapping (R3.1–R3.9).
- `signal-router.ts`: routes to the right decoder per active screen, discards partial state on screen change, blocks routing while Settings/Help open except for the LongHoldDetector feed (R4, R2.5, R9.12).
- `long-hold-detector.ts`: constructor rejects non-positive values, `setLongHoldMs` takes effect mid-press, example cases at boundary ms values.
- `switch.ts` + `TelegraphKey`: Space/Enter `keydown`/`keyup` on the Telegraph_Key call `preventDefault` and produce no `click`.
- `HelpAlarm`: the opening press cannot dismiss (`pressStartedAfterOpen`), a new press of 2000 ms dismisses, shorter presses are ignored.
- Focus: Screen activation and Enter in the Yes/No question field move focus to that Screen's Telegraph_Key.
- Yes/No speech: "Yes"/"No" for `en`, "Da"/"Nu" for `ro-RO`.
- `clock.ts`: `eventMs` and `nowMs` return whole milliseconds.
- `Composer.replaceCurrentWord`: examples (empty buffer, trailing space, single word).
- `storage-adapter.ts`: read/write happy path, throwing `localStorage`, malformed JSON per key.
- `suggestion-engine.ts`: a handful of concrete English/Romanian examples (e.g. prefix `"STA"` → includes `"stă"`), ranking example with mixed personal/word-list sources (R11.8).
- `speech.ts`, `sounder.ts`, `alarm.ts`: adapter contracts against faked Web Audio/Speech APIs (cancel-on-new-utterance, bell interval, click on down/up).
- React components (`@testing-library/react`): `HelpAlarm` open/close focus return, confirmation dialog focus-to-Keep, Tab_Bar arrow-key navigation, Scanner pause/resume, phrase-edit empty-field validation.

**Test environments.** Core tests (`src/core/**/*.test.ts`) stay in the Vitest `node` environment. React component tests (`src/**/*.test.tsx`) run in `jsdom`, set either with a per-file `// @vitest-environment jsdom` comment or with `environmentMatchGlobs: [['src/**/*.test.tsx', 'jsdom']]` in `vitest.config.ts` (R13.11). `@testing-library/user-event` drives keyboard and pointer interaction.

**Property tests** (fast-check, `src/core/prediction/suggestion-engine.property.test.ts`, `src/core/commands/long-hold-detector.property.test.ts` and the existing `src/core/composer/composer.property.test.ts`), each tagged with its design property, 100–200 runs, no real-time dependency:
- `Feature: speak-app, Property 1: ...` through `Property 9: ...` as listed above, one `fast-check` property per design property (per workflow rule: single property-based test per correctness property).

**Playwright** (`tests/e2e`):
- Keyboard-only smoke test: spell "HELLO" with Space only, SPEAK, assert Message_Display and a spoken-utterance stub were triggered (R14.1).
- Yes/No: one Space press → YES after settle window; two presses → NO (R14.2), using Playwright's clock control or real generous waits (no network).
- Long-hold opens Help_Alarm; 2 s hold closes it (R14.3).
- Phrase board: scanner highlight + one Space press speaks the highlighted phrase (R14.4).
- Tab/arrow/Enter-only navigation across all three screens (R14.5).
- axe accessibility check on each of the three screens plus Settings and Help_Alarm (R13.8).
- Results of the keyboard-only MCP verification recorded in `docs/kiro-journal.md` (R14.6).

**CI** (R13): `npm ci && npm run lint && npm test && npm run build`, each step gating the next; GitHub Pages publish on success, `base: '/spirit-telegraph/'` already set in `vite.config.ts`.

## Dependencies

Already installed: `react`, `react-dom`, `zustand`, `fast-check`, `vitest`, `eslint-plugin-jsx-a11y`. Sensors and adapters use only platform Web APIs (Pointer/Keyboard Events, Web Audio, Web Speech, `localStorage`, `navigator.vibrate`).

The test packages and fonts below are **not installed yet** and are added by this spec (R13.10).

**Dev dependencies** (`devDependencies`):
- `@testing-library/react`: renders React components in component tests.
- `@testing-library/user-event`: realistic keyboard and pointer events in component tests.
- `jsdom`: DOM environment for Vitest component tests (`*.test.tsx`).
- `@playwright/test`: runs the keyboard-only end-to-end smoke tests (`npm run test:e2e`).
- `@axe-core/playwright`: runs axe accessibility checks on each Screen in Playwright.

**Runtime dependencies** (`dependencies`, bundled by Vite, so no `public/fonts` copy and no request to another origin, R1.5):
- `@fontsource/atkinson-hyperlegible`: self-hosted UI font (OFL).
- `@fontsource/special-elite`: self-hosted message font (Apache-2.0).

The build copies each font package's license file into `dist` (R1.6), for example with a small Vite plugin or `scripts/copy-font-licenses.mjs` that reads `node_modules/@fontsource/*/LICENSE`. All packages use permissive licenses (MIT, Apache-2.0, OFL for fonts).
