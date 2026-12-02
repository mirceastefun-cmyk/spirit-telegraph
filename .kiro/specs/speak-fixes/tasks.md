# Implementation Plan: speak-fixes

## Overview

Four fixes to the existing `speak-app` code, in TypeScript. Order: typing speed setting, decoder wiring and decoder tests; calibration core and UI; kept suggestions; `useVoices` hook; favicon; i18n and axe checks; final checkpoint.

Each leaf task is sized for one commit. The suggested Conventional Commit message is on the line starting with "Commit:". Sub-tasks marked with `*` are optional property tests (fast-check, 100 to 200 runs, under 2 seconds, seed printed on failure). Unit tests are not optional.

## Tasks

- [x] 1. Typing speed setting (data layer)
  - [x] 1.1 Add `typingSpeedMs` to Settings, defaults and sanitising
    - In `src/app/storage-adapter.ts` add `typingSpeedMs` to `Settings`, `DEFAULT_SETTINGS` (150) and `RANGES` ([60, 600]).
    - Export `SPEED_PRESETS` (fast 100, normal 150, slow 250, verySlow 400).
    - In `sanitiseSettings`, round the clamped value with `Math.round`. Missing or non-numeric input falls back to 150.
    - Commit: `feat(settings): add typingSpeedMs setting with sanitising (speak-fixes task 1.1)`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.7, 1.8, 1.9_

  - [ ]* 1.2 Write property test for typing speed sanitising
    - **Property 1: Typing speed sanitisation always yields a valid in-range integer**
    - File: `src/app/storage-adapter.property.test.ts`
    - Commit: `test(settings): property test for typingSpeedMs sanitising (speak-fixes task 1.2)`
    - **Validates: Requirements 1.3, 1.9**

  - [x] 1.3 Write unit tests for typing speed defaults and edge inputs
    - Extend `src/app/storage-adapter.test.ts`: default is 150; `-5`, `1000`, `"150"`, `NaN`, `undefined`, `120.6` sanitise to documented values; save then load keeps the value.
    - Commit: `test(settings): unit tests for typingSpeedMs defaults and edges (speak-fixes task 1.3)`
    - _Requirements: 1.1, 1.3, 1.7, 1.8, 1.9_

  - [ ]* 1.4 Write property tests for preset activation and persistence
    - **Property 2: Speed preset activation sets the exact preset value**
    - **Property 3: Typing speed persists through a save/load round trip**
    - File: `src/app/store.property.test.ts`
    - Commit: `test(store): property tests for presets and speed persistence (speak-fixes task 1.4)`
    - **Validates: Requirements 1.5, 1.7, 1.8**

- [x] 2. Decoder wiring and decoder tests
  - [x] 2.1 Pass `typingSpeedMs` to the Morse decoder as `initialUnitMs`
    - In `src/app/use-signal-input.ts` read `typingSpeedMs` from the store, add it to the router effect dependencies and pass it to `createMorseDecoder` as `initialUnitMs`.
    - Do not touch the Composer: a speed change recreates only the router and decoder.
    - Commit: `feat(speak): create Morse decoder from typingSpeedMs (speak-fixes task 2.1)`
    - _Requirements: 1.10, 1.11, 1.12_

  - [x] 2.2 Add exact-timeline decoder tests for HELLO WORLD
    - Extend `src/core/morse/morse-decoder.test.ts`: decode "HELLO WORLD" from an exact 1:3:7 timeline at 80, 120, 180, 250 and 400 ms with `initialUnitMs` equal to the dot length.
    - Commit: `test(morse): decode HELLO WORLD at five dot lengths (speak-fixes task 2.2)`
    - _Requirements: 1.26_

  - [ ]* 2.3 Write property test for decoding with timing jitter
    - **Property 11: Morse decoding tolerates jitter at any typing speed in range**
    - Extend `src/core/morse/morse-decoder.property.test.ts`, reusing the existing jitter generator (each press and gap within 10 percent of 1:3:7).
    - Commit: `test(morse): property test for 10 percent jitter at any speed (speak-fixes task 2.3)`
    - **Validates: Requirements 1.27**

  - [ ]* 2.4 Write property tests for decoder replacement
    - **Property 4: Replacing the Morse decoder never changes the Composer buffer**
    - **Property 5: Decoding reflects the current typing speed, not a stale one**
    - File: `src/app/signal-router.property.test.ts`
    - Commit: `test(speak): property tests for decoder replacement on speed change (speak-fixes task 2.4)`
    - **Validates: Requirements 1.10, 1.11, 1.12**

- [ ] 3. Checkpoint - Typing speed and decoder
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Speed control UI
  - [ ] 4.1 Add speed control strings to both locale files
    - Add `settings.typingSpeed`, `settings.speedPreset.fast`, `.normal`, `.slow`, `.verySlow` and `settings.speedPreset.current` to `src/i18n/en.json` and `src/i18n/ro.json`, with Romanian diacritics.
    - Commit: `feat(i18n): speed control strings in en and ro (speak-fixes task 4.1)`
    - _Requirements: 5.2, 5.5, 6.1, 6.2, 6.3, 6.6_

  - [ ] 4.2 Add the Speed_Control and four preset buttons to the Settings panel
    - In `src/app/SettingsPanel.tsx` reuse `NumberField` for 60 to 600 with a visible label and the "ms" unit.
    - Add four preset buttons (at least 48 px, 3 px focus ring). Show the current value in ms and the matching preset name as text.
    - Commit: `feat(settings-ui): speed control with presets (speak-fixes task 4.2)`
    - _Requirements: 1.2, 1.4, 1.5, 1.6, 5.1, 5.2, 5.4, 5.5_

  - [ ] 4.3 Write unit tests for the Speed_Control
    - Extend `src/app/SettingsPanel.test.tsx`: shows current value and matching preset text; each preset sets its value; custom value shows no preset; out-of-range entry is clamped.
    - Commit: `test(settings-ui): speed control and presets (speak-fixes task 4.3)`
    - _Requirements: 1.2, 1.3, 1.5, 1.6, 5.2_

- [ ] 5. Calibration core
  - [ ] 5.1 Implement the pure `calibrationResult` function
    - Create `src/core/morse/calibration.ts` with `SPEED_RANGE` and `calibrationResult(durationsMs)`: median, clamp to [60, 600], round. Export from `src/core/index.ts`. Add a TSDoc comment naming R1.18 and R1.25.
    - Commit: `feat(morse): calibrationResult median and clamp (speak-fixes task 5.1)`
    - _Requirements: 1.18, 1.25_

  - [ ]* 5.2 Write property tests for `calibrationResult`
    - **Property 7: Calibration result is the clamped median of the durations**
    - **Property 8: Calibration result always lands in the speed range**
    - File: `src/core/morse/calibration.property.test.ts`
    - Commit: `test(morse): property tests for calibrationResult (speak-fixes task 5.2)`
    - **Validates: Requirements 1.18, 1.25, 1.28**

  - [ ] 5.3 Write unit tests for `calibrationResult`
    - File: `src/core/morse/calibration.test.ts`: five equal values, unsorted input, even-length input, clamping at 60 and 600, rounding of .5.
    - Commit: `test(morse): unit tests for calibrationResult (speak-fixes task 5.3)`
    - _Requirements: 1.18, 1.25_

  - [ ] 5.4 Add `setCalibrating` to the signal router
    - In `src/app/signal-router.ts` add a `calibrating` flag and `setCalibrating(boolean)`. While set, `feed` and `tick` skip the Morse decoder, long-hold detector and scanner, and do not trigger the Help alarm.
    - Commit: `feat(speak): router calibrating mode bypasses decoder (speak-fixes task 5.4)`
    - _Requirements: 1.16, 1.23_

  - [ ] 5.5 Write unit tests for router calibrating mode
    - Extend `src/app/signal-router.test.ts`: presses of any length produce no tokens or long-hold; normal decoding resumes after `setCalibrating(false)`.
    - Commit: `test(speak): router calibrating mode unit tests (speak-fixes task 5.5)`
    - _Requirements: 1.16_

  - [ ]* 5.6 Write property test for calibration bypass
    - **Property 6: Calibration presses never reach the decoder, long-hold detector or scanner**
    - Extend `src/app/signal-router.property.test.ts`.
    - Commit: `test(speak): property test for calibration bypass (speak-fixes task 5.6)`
    - **Validates: Requirements 1.16**

- [ ] 6. Calibration UI
  - [ ] 6.1 Add calibration strings to both locale files
    - Add `calibration.open`, `calibration.instruction`, `calibration.progressPrefix`, `calibration.result` (with `{0}`) and `calibration.cancel` to `en.json` and `ro.json`.
    - Commit: `feat(i18n): calibration strings in en and ro (speak-fixes task 6.1)`
    - _Requirements: 1.15, 1.20, 6.1, 6.2, 6.3, 6.4, 6.6_

  - [ ] 6.2 Create the `CalibrationView` component
    - Create `src/app/CalibrationView.tsx`: instruction, text progress "n / 5", `aria-live="polite"` announcer, Cancel button (at least 96 px tall), Escape to cancel, no time limit, no animation.
    - It records `up.t - down.t` for every press from `onSignal`, announces progress after each press, and on the 5th calls `onComplete(durations)`.
    - Add a local `interpolate(template, value)` helper that replaces `{0}`. Do not change `t()`.
    - Commit: `feat(calibration): CalibrationView component (speak-fixes task 6.2)`
    - _Requirements: 1.15, 1.16, 1.17, 1.18, 1.20, 1.21, 1.22, 1.23, 5.3, 5.6, 5.7, 5.8, 6.4_

  - [ ] 6.3 Write unit tests for `CalibrationView`
    - File: `src/app/CalibrationView.test.tsx`: instruction text and 0 / 5 count; each press updates count and announcer; any duration counts; fifth press calls `onComplete` with 5 durations; Escape and Cancel call `onCancel`; no timeout; Romanian result text contains N.
    - Commit: `test(calibration): CalibrationView behaviour (speak-fixes task 6.3)`
    - _Requirements: 1.15, 1.16, 1.17, 1.20, 1.21, 1.22, 1.23, 6.4_

  - [ ] 6.4 Wire calibration state through `useSignalInput` and `App`
    - In `use-signal-input.ts` expose `startCalibration` and `endCalibration`, which call `router.setCalibrating`.
    - In `src/app/App.tsx` own the `CalibrationState`, compute `blocked` so key events still flow during calibration, mount `CalibrationView`, and on completion call `updateSettings({ typingSpeedMs: calibrationResult(presses) })`.
    - On completion or cancel, call `endCalibration` and return focus to the Calibrate_Button that started it.
    - Commit: `feat(calibration): App-level calibration flow (speak-fixes task 6.4)`
    - _Requirements: 1.16, 1.19, 1.21, 1.22, 1.24_

  - [ ] 6.5 Add the Calibrate_Button to the Settings panel and Spell screen
    - Settings: button next to the Speed_Control. Spell screen: 96 px tall button placed in tab order after the Telegraph_Key and before the Suggestion_List.
    - Both capture a focus-return ref and request calibration from `App`.
    - Commit: `feat(calibration): Calibrate buttons on Settings and Spell screens (speak-fixes task 6.5)`
    - _Requirements: 1.13, 1.14, 1.24, 5.1, 5.2, 5.3, 5.4, 5.10_

  - [ ] 6.6 Write integration tests for the calibration flow
    - `src/app/SettingsPanel.test.tsx` and `src/app/App.test.tsx`: Calibrate_Button opens the view; five presses set `typingSpeedMs` to the median and announce "Your dot is N ms"; presses are not decoded; Escape and Cancel leave the speed unchanged; focus returns to the starting button; Settings entry point works.
    - Commit: `test(calibration): end-to-end calibration flow in jsdom (speak-fixes task 6.6)`
    - _Requirements: 1.13, 1.14, 1.15, 1.16, 1.19, 1.20, 1.21, 1.22, 1.24_

  - [ ]* 6.7 Write property tests for calibration completion
    - **Property 9: Completing a calibration sets the store's typing speed to the computed result**
    - **Property 10: The calibration announcement always names the computed result**
    - Files: `src/app/store.property.test.ts` (Property 9) and `src/app/CalibrationView.property.test.tsx` (Property 10).
    - Commit: `test(calibration): property tests for result and announcement (speak-fixes task 6.7)`
    - **Validates: Requirements 1.19, 1.20**

- [ ] 7. Checkpoint - Calibration
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Kept suggestions
  - [ ] 8.1 Add kept-suggestion strings to both locale files
    - Add `suggest.kept.shown` and `suggest.kept.cleared` to `en.json` and `ro.json`.
    - Commit: `feat(i18n): kept suggestion announcements in en and ro (speak-fixes task 8.1)`
    - _Requirements: 2.9, 6.1, 6.2, 6.3, 6.6_

  - [ ] 8.2 Capture Kept_Suggestions on Auto_Space
    - In `src/app/SpellScreen.tsx` add `kept` state `{ words, selected }`. On the `word-completed` event, compute `suggest(e.word, ...)` and store it with the current selected index.
    - Pass `kept ? kept.words : suggestions` and the matching selected index to `SuggestionList`. No time limit.
    - Commit: `feat(spell): keep finished word suggestions after auto-space (speak-fixes task 8.2)`
    - _Requirements: 2.1, 2.2, 2.7_

  - [ ] 8.3 Handle accept, next and clear for Kept_Suggestions
    - ACCEPT_SUGGESTION with `kept`: remove the trailing space, `replaceCurrentWord(kept.words[kept.selected])`, re-apply a space, record in Personal_Vocabulary, clear `kept`. With nothing to accept, leave the draft unchanged.
    - NEXT_SUGGESTION with `kept`: `selected = (selected + 1) % words.length`.
    - Any other Decoded_Symbol clears `kept`.
    - Commit: `feat(spell): accept, cycle and clear kept suggestions (speak-fixes task 8.3)`
    - _Requirements: 2.3, 2.4, 2.5, 2.6, 2.8_

  - [ ] 8.4 Announce Kept_Suggestions changes
    - Add a visually hidden `aria-live="polite"` paragraph in `SpellScreen.tsx`. Announce `suggest.kept.shown` on null to present and `suggest.kept.cleared` on present to null.
    - Commit: `feat(spell): announce kept suggestions state (speak-fixes task 8.4)`
    - _Requirements: 2.9_

  - [ ] 8.5 Write unit tests for kept suggestions
    - Extend `src/app/SpellScreen.test.tsx`: "HI" + Auto_Space + ACCEPT_SUGGESTION gives the suggestion plus one space; NEXT_SUGGESTION moves and wraps; BACKSPACE clears; ACCEPT with nothing leaves the draft; announcer text in English and Romanian.
    - Commit: `test(spell): kept suggestions behaviour (speak-fixes task 8.5)`
    - _Requirements: 2.3, 2.4, 2.5, 2.6, 2.8, 2.9, 2.10, 2.11_

  - [ ]* 8.6 Write property tests for kept suggestions
    - **Property 12: An auto-space keeps the finished word's suggestions as Kept_Suggestions**
    - **Property 13: Accepting a kept suggestion replaces the finished word and leaves one trailing space**
    - **Property 14: Next-suggestion wraps within the kept list**
    - **Property 15: Any symbol other than the two suggestion commands clears Kept_Suggestions**
    - **Property 16: Accepting with nothing to accept leaves the draft unchanged**
    - Files: `src/app/SpellScreen.property.test.tsx` and `src/core/composer/composer.property.test.ts`.
    - Commit: `test(spell): property tests for kept suggestions (speak-fixes task 8.6)`
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.8**

- [ ] 9. Voices hook
  - [ ] 9.1 Add `subscribeVoicesChanged` to the speech adapter and fakes
    - In `src/output/speech.ts` add `subscribeVoicesChanged(listener): () => void` to `SpeechAdapter`, the browser adapter (no-op unsubscribe when unsupported) and any generic adapter.
    - Create `src/app/test-fakes/speech.ts` with `createFakeSpeechAdapter` (`setVoices`, `fireVoicesChanged`, listener set). Add the method to the existing local fakes so they still type-check.
    - Commit: `feat(speech): subscribeVoicesChanged on SpeechAdapter and fakes (speak-fixes task 9.1)`
    - _Requirements: 3.2, 3.3, 3.10_

  - [ ] 9.2 Implement `useVoices`
    - Create `src/app/use-voices.ts`: subscribe in an effect keyed on `speech`, re-render on change, read `voicesFor(lang)` on each render, return `{ voices, noVoice }`. Unsubscribe on unmount.
    - Commit: `feat(speak): useVoices hook (speak-fixes task 9.2)`
    - _Requirements: 3.1, 3.2, 3.3, 3.8_

  - [ ] 9.3 Write unit tests for `useVoices`
    - File: `src/app/use-voices.test.tsx` with the fake adapter: empty list gives `noVoice`; `fireVoicesChanged` after adding a voice clears it; unmount leaves 0 listeners; language change recomputes.
    - Commit: `test(speak): useVoices hook behaviour (speak-fixes task 9.3)`
    - _Requirements: 3.2, 3.3, 3.8, 3.10_

  - [ ]* 9.4 Write property test for `useVoices`
    - **Property 17: The voices hook always reflects the adapter's current voice list and language**
    - File: `src/app/use-voices.property.test.tsx`
    - Commit: `test(speak): property test for useVoices (speak-fixes task 9.4)`
    - **Validates: Requirements 3.1, 3.2, 3.8**

  - [ ] 9.5 Use `useVoices` in all screens and the Settings panel
    - Replace the `isSupported() && !hasVoiceFor(...)` checks in `SpellScreen.tsx`, `YesNoScreen.tsx` and `PhraseBoard.tsx` with `useVoices`. Each shows the Voice_Notice with `role="status"` and text.
    - Replace the private `voiceschanged` effect in `SettingsPanel.tsx` with `useVoices`.
    - Commit: `fix(speak): shared voice notice via useVoices on all screens (speak-fixes task 9.5)`
    - _Requirements: 3.4, 3.5, 3.6, 3.7, 3.9_

  - [ ] 9.6 Write unit tests for the Voice_Notice on each screen
    - Extend `SpellScreen.test.tsx`, `YesNoScreen.test.tsx` and `PhraseBoard.test.tsx`: notice shows with no matching voice and disappears after `fireVoicesChanged` adds one.
    - Commit: `test(speak): voice notice on Spell, Yes/No and Phrase screens (speak-fixes task 9.6)`
    - _Requirements: 3.5, 3.6, 3.7, 3.11_

- [ ] 10. Favicon
  - [ ] 10.1 Add the candle favicon and link it in `index.html`
    - Create `public/favicon.svg` (`viewBox="0 0 16 16"`, candle body and distinct flame, only Seance_Palette hex values, no script, external reference, image or animation).
    - Add `<link rel="icon" type="image/svg+xml" href="%BASE_URL%favicon.svg" />` to `index.html`.
    - Commit: `feat(pwa): candle favicon (speak-fixes task 10.1)`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.8, 4.9_

  - [ ] 10.2 Write unit tests for the favicon and `index.html`
    - File: `src/app/favicon.test.ts`. It must live under `src/` because `vitest.config.ts` only includes `src/**/*.test.ts(x)` and `data/**/*.test.ts`, so a test in `public/` would never run (it would also be copied into `dist/`). Read `public/favicon.svg` and `index.html` with `node:fs` relative to the repo root (`process.cwd()`). Assert `viewBox`; no `<script`, `<image`, `<animate`, `http` hrefs; all colours in the Seance_Palette; `index.html` has the icon link.
    - Commit: `test(pwa): favicon file and link checks (speak-fixes task 10.2)`
    - _Requirements: 4.2, 4.3, 4.5, 4.8, 4.9_

  - [ ] 10.3 Write the favicon e2e test for the base path
    - File: `tests/e2e/favicon.spec.ts`: built `dist/index.html` references `/spirit-telegraph/favicon.svg` and the preview server returns 200 for it.
    - Commit: `test(e2e): favicon resolves under base path (speak-fixes task 10.3)`
    - _Requirements: 4.6, 4.7_

- [ ] 11. i18n and accessibility checks
  - [ ] 11.1 Write the locale key-set and diacritics test
    - Add or extend a Vitest file in `src/i18n/`: key set of `en.json` equals key set of `ro.json`; every new speak-fixes key has a non-empty value in both; the Romanian calibration and speed strings use ă, â, î, ș, ț where required (examples).
    - Commit: `test(i18n): en and ro key parity for speak-fixes (speak-fixes task 11.1)`
    - **Property 18: The key set of the English and Romanian locale files is identical**
    - **Validates: Requirements 6.2, 6.5, 6.6**

  - [ ] 11.2 Write Playwright axe and keyboard checks
    - File: `tests/e2e/speak-fixes.a11y.spec.ts`: axe has no violations on the Spell screen, Settings panel and Calibration view; Tab order is Telegraph_Key, Calibrate_Button, Suggestion_List; a keyboard-only calibration with Space completes.
    - Commit: `test(e2e): axe and keyboard checks for speak-fixes (speak-fixes task 11.2)`
    - _Requirements: 5.1, 5.4, 5.8, 5.9, 5.10_

- [ ] 12. Final checkpoint - Ensure all tests pass
  - Run `npm test`, `npm run lint`, `npm run build` and `npm run test:e2e`. Ensure all pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each leaf task is one commit; the suggested message names its speak-fixes task.
- `src/core` stays pure: `calibration.ts` has no DOM, timers or randomness.
- No new dependencies.
- The design does not specify a new `t()` signature; interpolation is local to components.
- Several tasks edit `SpellScreen.tsx`, `SettingsPanel.tsx` or the locale files, so the dependency graph places them in separate waves.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "5.1", "9.1", "10.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "2.1", "5.2", "5.3", "9.2", "10.2"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "4.1", "5.4", "9.3", "9.4", "10.3"] },
    { "id": 3, "tasks": ["4.2", "5.5", "6.1"] },
    { "id": 4, "tasks": ["4.3", "5.6", "6.2", "8.1"] },
    { "id": 5, "tasks": ["6.3", "6.4", "8.2"] },
    { "id": 6, "tasks": ["8.3"] },
    { "id": 7, "tasks": ["6.5"] },
    { "id": 8, "tasks": ["8.4"] },
    { "id": 9, "tasks": ["9.5"] },
    { "id": 10, "tasks": ["6.6", "6.7", "8.5", "8.6"] },
    { "id": 11, "tasks": ["9.6", "11.1", "11.2"] }
  ]
}
```
