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
Listens for `keydown`/`keyup` (Space, Enter, and J/K when `twoSwitchMode`), filters `repeat` and focused-element cases (R3.3, R3.6), and for pointer/touch press on the Telegraph_Key element (passed separately, see `TelegraphKey` component). Also listens for `window.blur` to emit a synthetic `up` (R3.9). Time comes only from `event.timeStamp` (R3.10), converted to an absolute ms clock shared with `performance.timeOrigin`.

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
  tick(nowMs: number): void; // called by a single rAF/interval loop at >= 20Hz (R4.4: every <= 50ms)
  onScreenChange(): void; // discards partial state (R4.5)
}
```
Pure routing logic with injected decoders, testable with fakes; no DOM access itself (keeps with "adapters at the edges").

### `src/core/commands/long-hold-detector.ts` (new, pure)
```ts
export interface LongHoldDetectorConfig {
  readonly longHoldMs: number; // 1500-10000, validated like other decoder configs
}
export class LongHoldDetector {
  constructor(config: LongHoldDetectorConfig);
  feed(event: SignalEvent): void;
  tick(nowMs: number): boolean; // true once per qualifying hold, then quiet until next press
}
```
Mirrors the `feed`/`tick` shape of `MorseDecoder`/`YesNoDecoder` (tech.md rule 3) so the router treats all three uniformly.

### `src/app/screens/SpellScreen.tsx`, `YesNoScreen.tsx`, `PhraseBoard.tsx`
Each owns its zone of the three-zone layout (design.md Layout) and reads/writes the Zustand store. `SpellScreen` renders `TickerTape`, `Candle`, `MessageDisplay`, `SuggestionList`, `CheatSheet` toggle, Caregiver_View toggle. `YesNoScreen` renders the question field, Telegraph_Key, big YES/NO, `AnswerHistory`. `PhraseBoard` renders the 9-item scannable list and the edit form.

### `src/app/HelpAlarm.tsx`
Full-screen overlay; opened by either `LongHoldDetector` hold or a `help-requested` `ComposerEvent`. Pulsing border capped at 2 Hz via a CSS animation gated by `prefers-reduced-motion`; closes on "I'm here" or a tracked 2000 ms press (separate, fixed, non-configurable detector instance — R9.9/9.11 use a literal 2000 ms, not `Long_Hold_Time`).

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

PBT applies only to the two new pure modules added by this spec: `suggestion-engine.ts` and `long-hold-detector.ts`. Everything else in this spec is UI wiring, adapters and persistence glue (React rendering, DOM events, localStorage, speechSynthesis) — example-based and integration/E2E tests fit those better than property tests (see Testing Strategy).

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
- `long-hold-detector.ts`: constructor range validation (1500–10000), example cases at boundary ms values.
- `storage-adapter.ts`: read/write happy path, throwing `localStorage`, malformed JSON per key.
- `suggestion-engine.ts`: a handful of concrete English/Romanian examples (e.g. prefix `"STA"` → includes `"stă"`), ranking example with mixed personal/word-list sources (R11.8).
- `speech.ts`, `sounder.ts`, `alarm.ts`: adapter contracts against faked Web Audio/Speech APIs (cancel-on-new-utterance, bell interval, click on down/up).
- React components (`@testing-library/react`): `HelpAlarm` open/close focus return, confirmation dialog focus-to-Keep, Tab_Bar arrow-key navigation, Scanner pause/resume, phrase-edit empty-field validation.

**Property tests** (fast-check, `src/core/prediction/suggestion-engine.property.test.ts` and `src/core/commands/long-hold-detector.property.test.ts`), each tagged with its design property, 100–200 runs, no real-time dependency:
- `Feature: speak-app, Property 1: ...` through `Property 7: ...` as listed above, one `fast-check` property per design property (per workflow rule: single property-based test per correctness property).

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

No new dependencies. `react`, `react-dom`, `zustand`, `fast-check`, `vitest`, `@testing-library/react`, `playwright`, `eslint-plugin-jsx-a11y` are already in `package.json` and cover every need of this spec (sensors and adapters use only platform Web APIs: Pointer/Keyboard Events, Web Audio, Web Speech, `localStorage`, `navigator.vibrate`).
