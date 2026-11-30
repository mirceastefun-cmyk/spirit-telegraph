# Implementation Plan: speak-app

## Overview

The design uses TypeScript, so all tasks use TypeScript. The plan follows this order: tooling, pure core additions with their properties, sensor and output adapters, store and persistence, app shell, early deploy, screens, a manual Playwright MCP verification, and finally the Playwright smoke test with axe.

Every task ends with `npm test` and `npm run lint` passing. A task is not done until both exit with code 0. Property tests are required, not optional. Each design property is its own sub-task and lives in its own `*.property.test.ts` file, runs 100 to 200 times, prints its seed on failure and uses no real time. Existing `signal-core` types and classes are reused unchanged.

## Tasks

- [x] 1. Dev dependencies and test environment
  - [x] 1.1 Install test packages and fonts, and configure jsdom for component tests
    - Add to `devDependencies`: `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `@playwright/test`, `@axe-core/playwright`
    - Add to `dependencies`: `@fontsource/atkinson-hyperlegible`, `@fontsource/special-elite`
    - In `vitest.config.ts` keep `src/core/**` tests in `node`, run `src/**/*.test.tsx` in `jsdom` (`environmentMatchGlobs`), add a setup file for `@testing-library/react` cleanup, and exclude `tests/e2e/**` from Vitest
    - Add one trivial `.test.tsx` render test of `App` to prove the jsdom environment works
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 13.10, 13.11, 1.5_

  - [x] 1.2 Add the Playwright configuration and `test:e2e` script
    - Create `playwright.config.ts` (Chromium only, `testDir: tests/e2e`, `webServer` running `npm run build` then `vite preview` on the `/spirit-telegraph/` base path, PowerShell-safe, no `&&`-chained env vars)
    - Add the `test:e2e` script to `package.json`; do not add a test file yet
    - Make sure ESLint covers `playwright.config.ts` and `tests/`
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 13.8, 13.9_

- [x] 2. Pure core additions and their properties
  - [x] 2.1 Implement `LongHoldDetector` and `effectiveHoldThreshold`
    - Create `src/core/commands/long-hold-detector.ts` with `feed`, `tick(nowMs): boolean`, `setLongHoldMs`, and a constructor that rejects non-positive or non-finite values
    - Add `effectiveHoldThreshold(screen, longHoldTimeMs, morseLongHoldMs)`: `max` of both on `spell`, `longHoldTimeMs` on `yesno` and `phrases`
    - Add TSDoc naming requirements, export from `src/core/index.ts`, and write example unit tests (boundary ms, `setLongHoldMs` mid-press, `up` cancels, fires once)
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 9.1, 9.16_

  - [x] 2.2 Write property test for the long hold timing
    - File: `src/core/commands/long-hold-detector.timing.property.test.ts`
    - **Property 7: Long hold fires once per qualifying press, at the configured threshold**
    - **Validates: Requirements 9.1**

  - [x] 2.3 Write property test for the effective hold threshold
    - File: `src/core/commands/long-hold-detector.threshold.property.test.ts`
    - **Property 8: Spell threshold is the larger of the setting and the decoder threshold**
    - **Validates: Requirements 9.1, 9.16**

  - [x] 2.4 Add `Composer.replaceCurrentWord`
    - Edit `src/core/composer/composer.ts`: replace only the text after the last space (the whole buffer if there is no space, the empty tail after a trailing space) with `word`
    - Add TSDoc `Implements speak-app R11.19, R11.20` and example tests in `composer.test.ts` (empty buffer, trailing space, single word, multiple words)
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 11.19, 11.20_

  - [x] 2.5 Write property test for `replaceCurrentWord`
    - Add to the existing `src/core/composer/composer.property.test.ts`
    - **Property 9: replaceCurrentWord changes only the last word**
    - **Validates: Requirements 11.19, 11.20**

  - [x] 2.6 Implement the suggestion engine
    - Create `src/core/prediction/suggestion-engine.ts` with `foldDiacritics`, cedilla normalisation (ş→ș, ţ→ț) and `suggest(prefix, wordList, personalVocab, limit = 3)`
    - Ranking: personal vocabulary first (higher use count first, ties by input order), then word list in frequency order; dedupe by folded form plus spelling; empty or whitespace prefix returns `[]`; keep diacritics in returned words
    - Pure and deterministic; TSDoc requirement references; export from `src/core/index.ts`; example unit tests (English, Romanian `STA` → `stă`, mixed-source ranking)
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.18_

  - [x] 2.7 Write property test for prefix matching
    - File: `src/core/prediction/suggestion-engine.prefix.property.test.ts`
    - **Property 1: Suggestions only match the prefix's folded form**
    - **Validates: Requirements 11.2**

  - [x] 2.8 Write property test for deduplication
    - File: `src/core/prediction/suggestion-engine.dedupe.property.test.ts`
    - **Property 2: Suggestions are deduplicated by folded form and spelling**
    - **Validates: Requirements 11.3**

  - [x] 2.9 Write property test for the empty prefix
    - File: `src/core/prediction/suggestion-engine.empty.property.test.ts`
    - **Property 3: Empty prefix yields no suggestions**
    - **Validates: Requirements 11.4**

  - [x] 2.10 Write property test for diacritics and cedilla normalisation
    - File: `src/core/prediction/suggestion-engine.diacritics.property.test.ts`
    - **Property 4: Diacritics are preserved, cedillas are normalised**
    - **Validates: Requirements 11.5, 11.6**

  - [x] 2.11 Write property test for use-count ranking
    - File: `src/core/prediction/suggestion-engine.ranking.property.test.ts`
    - **Property 5: Higher use count ranks first within the same source**
    - **Validates: Requirements 11.7**

  - [x] 2.12 Write property test for determinism
    - File: `src/core/prediction/suggestion-engine.determinism.property.test.ts`
    - **Property 6: Suggestions are deterministic**
    - **Validates: Requirements 11.9**

  - [x] 2.13 Add the word list build script, data files and attribution
    - Create `scripts/build-word-lists.mjs` that reads hermitdave/FrequencyWords `en` and `ro` frequency files, filters (lowercase, letters only, normalises ş/ţ, drops duplicates, keeps the top 3,000) and writes `data/words-en.json` and `data/words-ro.json`; add an npm script `build:words` that works in PowerShell
    - Run the script once and commit the two 3,000-word files (the script is a developer-time tool, not a runtime or CI step)
    - Create `data/README.md` naming the source, license CC BY-SA 4.0, source URL, retrieval date and the filtering applied
    - Add a unit test that both files hold exactly 3,000 unique words and contain no cedilla forms
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 11.10, 11.11, 11.6_

- [x] 3. Switch sensor and output adapters
  - [x] 3.1 Implement the clock and the switch sensor
    - Create `src/sensors/clock.ts` (`eventMs` = rounded `event.timeStamp`, `nowMs` = rounded `performance.now()`)
    - Create `src/sensors/switch.ts` with `attachSwitchInput(target, options)`: Space/Enter down/up (ignoring `repeat`), J/K pulses on channels 0/1 in two-switch mode, pointer and touch down/up/cancel on a registered Telegraph_Key element, window `blur` emits `up`, key events on buttons, tabs and text fields left alone unless the target is the Telegraph_Key, `preventDefault` on Space/Enter for the Telegraph_Key
    - Unit tests with `jsdom` and fake events for each criterion
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.9, 3.10, 3.11_

  - [x] 3.2 Implement the speech adapter
    - Create `src/output/speech.ts` behind an interface: `speak`, `cancel`, `isSupported`, `hasVoiceFor(lang)`, `voicesFor(lang)`, voice/rate/pitch/language options, BCP-47 prefix matching, cancel on a new utterance, default-voice fallback
    - Add the Yes/No spoken-word lookup (`Yes`/`No`, `Da`/`Nu`) next to the i18n files as data
    - Unit tests against a fake `speechSynthesis`
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.7, 8.3, 8.4_

  - [x] 3.3 Implement the sounder, bell and vibration adapters
    - Create `src/output/sounder.ts` (Web Audio click for `down` and `up`), `src/output/alarm.ts` (generated Bell_Sound repeating at most every 3 s, volume setting, blocked-audio rejection caught and retried on next user input, stop) and `src/output/vibration.ts` (feature-detected 30 ms pulse and repeating alarm pattern)
    - No recorded audio; all adapters behind interfaces; unit tests against a fake `AudioContext` and `navigator.vibrate`
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 5.8, 5.9, 9.5, 9.6, 9.14_

- [x] 4. Store and persistence
  - [x] 4.1 Implement the storage adapter
    - Create `src/app/storage-adapter.ts`: keys prefixed `spirit-telegraph.`, try/catch on every read and write, per-key shape guards, defaults for corrupt or missing values without touching other keys, a degraded flag when storage throws
    - Clamp out-of-range settings values to their documented ranges on load
    - Unit tests: happy path, throwing `localStorage`, malformed JSON per key, settings serialise-then-parse equality using a fast-check generator for valid settings
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 12.1, 12.2, 12.5, 12.6, 12.7_

  - [x] 4.2 Implement the Zustand store
    - Create `src/app/store.ts` with settings, 9 default phrases (English and Romanian), draft, personal vocabulary, message history (cap 50), `persistenceDegraded` flag, and actions (including `resetSettings` that keeps phrases, draft and history, and `restorePhrases`)
    - Load from the storage adapter at start and write changed slices back
    - Unit tests: loading, persistence, 51st history entry drops the oldest, vocabulary count increments, reset keeps phrases/draft/history
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.8, 10.1, 10.11, 10.13, 11.17_

- [x] 5. App shell, theme, fonts and tabs
  - [x] 5.1 Add design tokens, themes and fonts
    - Create `src/ui/theme/tokens.css` with the Seance and Daylight values from the design, import the two fontsource packages in `src/main.tsx`, apply Atkinson Hyperlegible for UI and Special Elite for message text
    - Support `prefers-contrast: more` (Daylight unless the user chose a theme), the Large text option (UI text at least 25% larger), `prefers-reduced-motion`, and a 3 px focus indicator
    - Add `scripts/copy-font-licenses.mjs` and a Vite plugin or build hook that copies each font package's license into `dist`; confirm `base: '/spirit-telegraph/'` in `vite.config.ts`
    - Unit test the theme application logic and a contrast-ratio check (at least 7:1) of the message and answer token pairs for both themes
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 13.4_

  - [x] 5.2 Build the shell, tab bar and i18n
    - Create `src/i18n/en.json` and `src/i18n/ro.json` and a small `t()` helper; no hard-coded UI text
    - Update `src/app/App.tsx` with the Tab_Bar (Spell, Yes/No, Phrases, Settings button) using roles `tablist`/`tab`, Left/Right arrow focus movement, placeholder Screens, UI language switching, and the persistence notice
    - Component tests with `@testing-library/react` and `user-event` for tab activation, arrow keys, and language switching; targets at least 48×48 px
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 2.1, 2.2, 2.3, 2.6, 2.7, 2.8, 12.5_

- [ ] 6. GitHub Actions deploy
  - [~] 6.1 Add the CI and Pages deploy workflow
    - Create `.github/workflows/deploy.yml`: trigger on push to `main`; steps `npm ci`, `npm run lint`, `npm test`, `npm run build` in order; upload `dist` and publish to GitHub Pages with the `actions/configure-pages`, `upload-pages-artifact` and `deploy-pages` actions and the needed `pages: write` and `id-token: write` permissions
    - Verify `vite.config.ts` sets `base: '/spirit-telegraph/'`; `npm run build` must succeed locally
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.9_

- [ ] 7. Screens, Help alarm and suggestion UI
  - [~] 7.1 Implement the signal router, Telegraph_Key and focus behaviour
    - Create `src/app/signal-router.ts` (routes to `MorseDecoder`, `YesNoDecoder` or Scanner by active screen; always feeds `LongHoldDetector`; blocked while Settings, the Help alarm or the phrase edit form is open; `tick` with `nowMs()` every 50 ms or less; `onScreenChange` discards partial state; updates the detector with `effectiveHoldThreshold`)
    - Create `src/ui/TelegraphKey.tsx` (at least 96 px tall, registered with the switch sensor, Space/Enter `preventDefault`) and a `useFocusTelegraphKey` hook that focuses the key when a Screen becomes active
    - Wire `attachSwitchInput` and the tick loop into `App.tsx`; configure the `MorseDecoder` mode from Two-switch mode
    - Unit tests with fake decoders for routing, blocking, screen change, and component tests that Space on the key produces no click and Space on a tab does not reach a decoder
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 2.5, 3.8, 3.11, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.10, 8.2_

  - [~] 7.2 Implement the Settings panel
    - Create `src/app/SettingsPanel.tsx`: theme, UI language, speech language, voice list filtered by language, rate (0.5 to 2.0), "Test voice", Long_Hold_Time (1500 to 10000 ms), settle window (500 to 10000 ms), Scan_Interval (0.5 to 10 s), Sounder click, Vibration, Alarm volume, Two-switch mode, Large text, "Reset to defaults" with confirmation, Voice_Notice and the no-speech notice
    - Focus moves into the panel on open and returns to the opening button on close; a "Test alarm" button is added in the Help alarm task
    - Component tests for focus handling, value clamping and the voice list behaviour with a fake speech adapter
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 1.3, 2.4, 2.5, 7.2, 7.3, 7.4, 7.5, 7.6, 10.9, 12.8, 8.2_

  - [~] 7.3 Implement the Help alarm
    - Create `src/app/HelpAlarm.tsx` (full viewport overlay, HELP NEEDED at 96 px or more, text label plus border pulse at most 2 Hz, `aria-live="assertive"` announcement, bell repeat, vibration, one-time speech of "Help needed", "I'm here" button, "Test alarm" label variant)
    - Open on a `LongHoldDetector` hold on any screen and on the Composer `help-requested` event; dismiss only by a press that began after opening and lasts at least 2000 ms, or by "I'm here"; ignore the opening press and shorter presses; send no events to decoders; on close stop sound and vibration, discard partial state, return focus
    - Add the "Test alarm" button to the Settings panel
    - Component tests for open, ignored opening press, 2000 ms dismissal, focus return and blocked audio retry
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 9.13, 9.14, 9.15, 9.16, 6.11_

  - [~] 7.4 Implement the Spell screen feedback
    - Create the Spell screen with `MessageDisplay` (Special Elite, at least 48 px), `TickerTape`, `Candle` (brightness change only, at most 3 changes per second, back to steady within 600 ms), `LetterAnnouncer` (`aria-live="polite"`), the unknown-symbol hint (removed on the next valid token), sounder click and vibration per settings, and the Voice_Notice
    - Wire `MorseDecoder` tokens into the `Composer`, persist the draft, and start the Composer from the saved draft
    - SPEAK speaks non-empty text through the speech adapter and adds it to the history; empty text shows "Nothing to say yet"
    - Component tests with a fake decoder timeline and fake adapters
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 6.3, 6.4, 7.4, 7.8, 12.3_

  - [~] 7.5 Implement Spell screen commands, cheat sheet, caregiver view and history
    - CLEAR opens a confirmation dialog showing the text, with "Clear" and "Keep" buttons, initial focus on "Keep", Escape keeps; "Clear" calls `confirmClear`
    - Cheat_Sheet toggle listing the 48 alphabet entries and the seven commands with their patterns; Caregiver_View toggle showing only the Message_Display at full size with a close control while the announcer, Help alarm and switch input stay active
    - Message_History list that opens and offers a "put back" button per entry
    - Component tests for dialog focus and keyboard, cheat sheet content, caregiver view and history restore
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 6.1, 6.2, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 12.9_

  - [~] 7.6 Implement the suggestion list UI
    - Create `SuggestionList` below the Message_Display using `suggest` with the speech-language word list (load `data/words-*.json`) and the personal vocabulary; select the first suggestion when the current word changes
    - ACCEPT_SUGGESTION calls `replaceCurrentWord` with the upper-case suggestion, appends a space and records the word; with no suggestion it changes nothing; NEXT_SUGGESTION cycles and wraps; a SPACE token records the completed word
    - Component tests for accept, next, wrap, empty case and vocabulary counts
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 11.12, 11.13, 11.14, 11.15, 11.16, 11.17_

  - [~] 7.7 Implement the Yes/No screen
    - Create the Yes/No screen: question field, Telegraph_Key, `YesNoDecoder` configured with source `switch` and the `settleMs` setting, YES with a check mark in green and NO with a cross in orange (text plus icon), `aria-live="polite"` announcement, spoken answer by speech language, Answer_History of the last 5 entries, "New question" button, hint text, Enter in the question field moves focus to the key without feeding a decoder, typing sends no events
    - Show the Voice_Notice; component tests for one press → YES, two presses → NO using fake timelines, history cap and the Enter focus behaviour
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 7.4_

  - [~] 7.8 Implement the Phrase board, scanner and phrase editor
    - Create a pure-logic `Scanner` in `src/app` (interval stepping, wrap, restart after speaking, pause and resume, blocked while a dialog or the edit form is open) and the Phrase_Board with 9 phrases shown in the speech language, a highlight with a thick outline plus a text marker, and no animation under reduced motion
    - A `down` event speaks the highlighted phrase and shows it in the message area; click, tap or Enter on a phrase speaks it; "Pause scanning" and "Resume scanning"; Telegraph_Key with focus on activation; Voice_Notice
    - "Edit phrases" form for English and Romanian text with empty-field validation naming the field, "Restore defaults" with confirmation
    - Unit tests for the Scanner and component tests for speaking, pause, editing, validation and restore
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.10, 10.11, 10.12, 10.13, 10.14, 10.15, 7.4, 7.8_

- [ ] 8. Playwright MCP keyboard-only verification
  - [~] 8.1 Verify the acceptance flows manually with the Playwright MCP server
    - Not a test file. Run `npm run build` and `npm run preview` in a separate terminal, then drive the app in a real browser with the Playwright MCP server using keyboard input only on a fresh profile
    - Check and record pass or fail for: spell HELLO with Space only and SPEAK; one press → YES and two presses → NO; hold Space for the Long_Hold_Time to open Help and hold 2 s to close it; speak a phrase with one Space press; reach all three Screens with Tab, arrow keys, Enter or Space only
    - Record the date, steps and results in `docs/kiro-journal.md`, and fix any defect found in the app before finishing
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6_

- [ ] 9. Playwright smoke test with axe
  - [~] 9.1 Write the keyboard-only smoke test and axe checks
    - Create `tests/e2e/smoke.spec.ts`: keyboard-only Spell flow (HELLO then SPEAK with a stubbed `speechSynthesis`), Yes/No, Help open and close, a phrase spoken, tab navigation across the Screens
    - Run `@axe-core/playwright` on the Spell, Yes/No and Phrases Screens, the Settings panel and the Help alarm, and fail on any violation
    - Run `npm run test:e2e` once to confirm it passes; keep the test independent of the real network
    - Finish with `npm test` and `npm run lint` passing
    - _Requirements: 13.8, 14.1, 14.2, 14.3, 14.4, 14.5_

- [~] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Property tests are required (no `*` suffix). Each of Properties 1 to 9 is a separate sub-task in its own file, so tasks that share no file can run in parallel.
- Tasks 7.1 to 7.8 edit `App.tsx` and the i18n files, so they run in separate waves.
- Task 8.1 is a manual run with the Playwright MCP server. It does not create a test file.
- Requirement numbers refer to `requirements.md` of this spec (for example 11.2 is Requirement 11, criterion 2).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.4"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.5", "2.6"] },
    { "id": 3, "tasks": ["2.7", "2.8", "2.9", "2.10", "2.11", "2.12", "2.13", "3.1", "3.2", "3.3"] },
    { "id": 4, "tasks": ["4.1"] },
    { "id": 5, "tasks": ["4.2"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["6.1", "7.1"] },
    { "id": 9, "tasks": ["7.2"] },
    { "id": 10, "tasks": ["7.3"] },
    { "id": 11, "tasks": ["7.4"] },
    { "id": 12, "tasks": ["7.5"] },
    { "id": 13, "tasks": ["7.6"] },
    { "id": 14, "tasks": ["7.7"] },
    { "id": 15, "tasks": ["7.8"] },
    { "id": 16, "tasks": ["8.1"] },
    { "id": 17, "tasks": ["9.1"] }
  ]
}
```
