# Kiro build journal

A running log of how Kiro was used to build Spirit Telegraph, kept for the Kiroween 2026 write-up.
Add an entry whenever Kiro does something worth remembering, good or bad. Screenshots go in `docs/screenshots/`.

| Date | Kiro surface | Feature | What happened | Evidence |
|------|--------------|---------|---------------|----------|
| 2026-11-17 | IDE | Steering | Added project steering docs (product, tech, structure, accessibility, design), drafted with help from Claude and reviewed by me. | `.kiro/steering/` |
| 2026-11-29 | IDE, custom agent (`property-hunter`) | signal-core hardening | The `property-hunter` agent wrote new fast-check properties for the decoders, composer and encoders and found 7 bugs (one existing property, P2, was flaky because of one of them). Fixes: presses under a minimum press time are ignored (tremor/bounce); Morse gap thresholds are learned from intra-letter, letter and word gap clusters (geometric means); the Tap word gap is learned from a word-pause mean; the composer's 10,000-character limit covers spaces; `YesNoDecoder.feed` resolves an unticked old window; encoders accept ASCII only before case folding; a repeated `down` is ignored. requirements.md and design.md were updated; P2 and the Tap P3 jitter seeds that failed (1250508417, -356502085, -1689827979) now pass, and the Morse and Tap property tests passed 20 runs in a row. | `src/core/**/*.property.test.ts`, `.kiro/specs/signal-core/` |
| 2026-11-30 | IDE | Specs | Task 1.1 found the dev dependencies and the jsdom test environment already in place and verified, and lint and tests passed with no failures to fix. | `speak-app` task 1.1 |
| 2026-11-30 | IDE | Specs | Task 1.2 added the Playwright config, a PowerShell-safe e2e server script and ESLint coverage of tests/ and config files, and lint and tests passed with no failures to fix. | `speak-app` task 1.2 |
| 2026-11-30 | IDE | Specs | Task 2.1 added the pure LongHoldDetector and effectiveHoldThreshold with unit tests, and lint and tests passed with no failures to fix. | `speak-app` task 2.1 |
| 2026-11-30 | IDE | Specs | Task 2.4 added Composer.replaceCurrentWord with example tests, and lint and tests passed with no failures to fix. | `speak-app` task 2.4 |
| 2026-11-30 | IDE | Specs | Task 2.2 added the long hold timing property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.2 |
| 2026-11-30 | IDE | Specs | Task 2.3 added the effective hold threshold property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.3 |
| 2026-11-30 | IDE | Specs | Task 2.5 added the replaceCurrentWord property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.5 |
| 2026-11-30 | IDE | Specs | Task 2.6 added the pure suggestion engine with unit tests, and lint and tests passed with no failures to fix. | `speak-app` task 2.6 |
| 2026-11-30 | IDE | Specs | Task 2.7 added the prefix matching property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.7 |
| 2026-11-30 | IDE | Specs | Task 2.8 added the deduplication property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.8 |
| 2026-11-30 | IDE | Specs | Task 2.9 added the empty prefix property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.9 |
| 2026-11-30 | IDE | Specs | Task 2.10 added the diacritics and cedilla normalisation property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.10 |
| 2026-11-30 | IDE | Specs | Task 2.11 added the use-count ranking property test, and lint and tests passed with no failures to fix. | `speak-app` task 2.11 |
| 2026-11-30 | IDE | Specs | Task 2.12 added the determinism property test, and lint failed on missing URL and fetch globals from the parallel word-list script until task 2.13 added them. | `speak-app` task 2.12 |
| 2026-11-30 | IDE | Specs | Task 2.13 added the word list build script, two 3000-word data files, attribution and a unit test, and fixed ESLint globals for the script. | `speak-app` task 2.13 |
| 2026-11-30 | IDE | Specs | Task 3.1 added the clock and the switch sensor with jsdom tests, and lint and tests passed with no failures to fix. | `speak-app` task 3.1 |
| 2026-11-30 | IDE | Specs | Task 3.2 added the speech adapter and the spoken Yes/No lookup, and lint and tests passed with no failures to fix. | `speak-app` task 3.2 |
| 2026-11-30 | IDE | Specs | Task 3.3 added the sounder, bell and vibration adapters, and lint and tests passed with no failures to fix. | `speak-app` task 3.3 |

| 2026-11-30 | IDE | Specs | Task 4.1 added the storage adapter with per-key guards, clamping and tests, and lint and tests passed with no failures to fix. | `speak-app` task 4.1 |
| 2026-11-30 | IDE | Specs | Task 4.2 added the Zustand store with persistence, history cap and reset actions, and lint and tests passed with no failures to fix. | `speak-app` task 4.2 |
| 2026-11-30 | IDE | Specs | Task 5.1 added design tokens, themes, fonts and font license copying with contrast tests, and lint and tests passed with no failures to fix. | `speak-app` task 5.1 |
| 2026-11-30 | IDE | Specs | Task 5.2 added the i18n files, the shell with an accessible tab bar and component tests, and lint and tests passed with no failures to fix. | `speak-app` task 5.2 |
| 2026-11-30 | IDE | Specs | Task 6.1 added the GitHub Actions workflow that runs lint, tests and build then deploys dist to GitHub Pages, and lint and tests passed with no failures to fix. | `speak-app` task 6.1 |
| 2026-11-30 | IDE | Specs | Task 7.1 added the signal router, Telegraph_Key and focus hook wired into the app, and lint and tests passed with no failures to fix. | `speak-app` task 7.1 |
| 2026-11-30 | IDE | Specs | Task 7.2 added the Settings panel with focus handling, clamping and voice list tests, and lint and tests passed with no failures to fix. | `speak-app` task 7.2 |
| 2026-11-30 | IDE | Specs | Task 7.3 added the Help alarm overlay with the Test alarm button and component tests, and lint and tests passed with no failures to fix. | `speak-app` task 7.3 |
| 2026-11-30 | IDE | Specs | Task 7.4 added the Spell screen with ticker tape, candle, message display and SPEAK wiring, and lint and tests passed with no failures to fix. | `speak-app` task 7.4 |
| 2026-11-30 | IDE | Specs | Task 7.5 added the CLEAR dialog, cheat sheet, caregiver view and message history, and lint and tests passed with no failures to fix. | `speak-app` task 7.5 |
| 2026-11-30 | IDE | Specs | Task 7.6 added the suggestion list and kept the switch live in caregiver view, and lint and tests passed with no failures to fix. | `speak-app` task 7.6 |
| 2026-11-30 | IDE | Specs | Task 7.7 added the Yes/No screen with answer history and spoken answers, and lint and tests passed with no failures to fix. | `speak-app` task 7.7 |
| 2026-11-30 | IDE | Specs | Task 7.8 added the real scanner, phrase board and phrase editor, and lint and tests passed with no failures to fix. | `speak-app` task 7.8 |
| 2026-11-30 | IDE | Hooks | The CI build caught a type error that lint and Vitest do not check, so the post-task hook now also runs tsc. | GitHub Actions run #2 |
| 2026-11-30 | MCP | Playwright | Task 8.1 manual keyboard-only run, see the section "Manual verification" below. | `speak-app` task 8.1 |
| 2026-11-30 | IDE | Specs | Added the Playwright keyboard-only smoke test with axe checks on five views, and set Playwright to one worker after parallel runs misread key timings; lint, tests and tsc passed. | `speak-app` task 9.1 |
| 2026-12-01 | IDE | Specs | Final checkpoint: lint, 395 unit and property tests, build and 9 Playwright tests all passed with no fixes needed. | `speak-app` task 10 |
| 2026-12-02 | IDE | Specs | Added the typingSpeedMs setting with defaults, range clamping and presets; I updated one test generator that the new field broke, and lint, tests and tsc then passed. | `speak-fixes` task 1.1 |
| 2026-12-02 | IDE | Specs | Added unit tests for typingSpeedMs defaults, edge inputs and save/load; the disk was full on the first run so verification waited, then lint, tests and tsc all passed. | `speak-fixes` task 1.3 |
| 2026-12-02 | IDE | Specs | Added HELLO WORLD decoder tests at five dot lengths with an exact 1:3:7 timeline; lint, tests and tsc passed with no fixes needed. | `speak-fixes` task 2.2 |
| 2026-12-02 | IDE | Specs | Wired typingSpeedMs into the Morse decoder as initialUnitMs so a speed change recreates only the router and decoder; lint, tests and tsc passed with no fixes needed. | `speak-fixes` task 2.1 |
| 2026-12-02 | IDE | Specs | Added a fast-check property test that decodes HELLO WORLD with 10 percent jitter at any typing speed from 60 to 600 ms; lint, tests and tsc passed with no fixes needed. | `speak-fixes` task 2.3 |
| 2026-12-02 | IDE | Specs | Checkpoint run: lint, 413 tests and tsc all passed with no fixes needed. | `speak-fixes` task 3 |
| 2026-12-02 | IDE | Specs | Added the locale strings for the typing speed control in en.json and ro.json; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 4.1 |
| 2026-12-02 | IDE | Specs | Added the typing speed control and presets to the Settings panel; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 4.2 |
| 2026-12-02 | IDE | Specs | Added the pure calibrationResult function (median, clamp to 60-600, round); lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 5.1 |
| 2026-12-02 | IDE | Specs | Added 7 unit tests for calibrationResult covering equal, unsorted, even-length, clamping and .5 rounding; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 5.3 |
| 2026-12-02 | IDE | Specs | Added setCalibrating to the signal router so calibration presses bypass the decoder, long-hold detector and scanner; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 5.4 |
| 2026-12-02 | IDE | Specs | Added three unit tests for router calibrating mode, covering bypass at any press length and resumed decoding; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 5.5 |
| 2026-12-02 | IDE | Specs | Added subscribeVoicesChanged to the speech adapter and its fakes. | `speak-fixes` task 9.1 |
| 2026-12-02 | IDE | Specs | Added the candle favicon and linked it in index.html. | `speak-fixes` task 10.1 |
| 2026-12-02 | IDE | Specs | Implemented the useVoices hook. | `speak-fixes` task 9.2 |
| 2026-12-02 | IDE | Specs | Wrote unit tests for the favicon and index.html; tsc rejected the node:fs, node:path and process imports because there are no node types, so the test now uses raw imports. | `speak-fixes` task 10.2 |
| 2026-12-02 | IDE | Specs | Added 5 unit tests for useVoices covering the empty list, voice changes, unmount cleanup and language changes; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 9.3 |
| 2026-12-02 | IDE | Specs | Added the favicon e2e test that checks the built index.html and the preview server under the base path. | `speak-fixes` task 10.3 |
| 2026-12-02 | IDE | Specs | Added the calibration strings to en.json and ro.json with Romanian diacritics; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 6.1 |
| 2026-12-02 | IDE | Specs | Added the kept-suggestion announcement strings to en.json and ro.json; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 8.1 |
| 2026-12-02 | IDE | Specs | Added the CalibrationView component for calibrating the typing speed. | `speak-fixes` task 6.2 |
| 2026-12-02 | IDE | Specs | Kept the suggestions of a finished word on the Spell screen after the automatic space. | `speak-fixes` task 8.2 |
| 2026-12-02 | IDE | Specs | Added unit tests for CalibrationView; tsc later failed because the test events lacked the channel field, and adding channel 0 fixed it. | `speak-fixes` task 6.3 |
| 2026-12-02 | IDE | Specs | Wired the calibration flow into the App. | `speak-fixes` task 6.4 |
| 2026-12-02 | IDE | Specs | Accept, cycle and clear the kept suggestions on the Spell screen. | `speak-fixes` task 8.3 |
| 2026-12-02 | IDE | Specs | Added Calibrate buttons to the Settings panel and the Spell screen, both asking App to start calibration. | `speak-fixes` task 6.5 |
| 2026-12-02 | IDE | Specs | Added a hidden live region on the Spell screen that announces when kept suggestions appear or go away. | `speak-fixes` task 8.4 |
| 2026-12-02 | IDE | Specs | Switched the Spell, Yes/No and Phrase screens and the Settings panel to the shared useVoices hook, so the voice notice appears with role status and clears when voices load. | `speak-fixes` task 9.5 |
| 2026-12-02 | IDE | Specs | Wrote unit tests for the kept word suggestions on the Spell screen. | `speak-fixes` task 8.5 |
| 2026-12-02 | IDE | Specs | Wrote calibration integration tests and fixed the App.tsx calibration wiring that task 6.4 had left missing. | `speak-fixes` task 6.6 |
| 2026-12-02 | IDE | Specs | Added a test that checks the English and Romanian locale files have the same keys and that the Romanian speed and calibration strings use correct diacritics. | `speak-fixes` task 11.1 |
| 2026-12-02 | IDE | Specs | Added unit tests that show the voice notice on the Spell, Yes/No and Phrase screens when no voice matches and hide it after voices load; lint, tests and tsc passed with no failures to fix. | `speak-fixes` task 9.6 |
| 2026-12-02 | IDE | Specs | Added Playwright axe and keyboard checks for the Spell screen, Settings panel and Calibration view; I moved the TelegraphKey earlier in the DOM so the tab order is key, Calibrate button, suggestions. | `speak-fixes` task 11.2 |
| 2026-12-02 | IDE | Specs | Checkpoint run: lint, 481 tests and tsc all passed with no fixes needed. | `speak-fixes` task 7 |
| 2026-12-02 | IDE | Specs | Final checkpoint: 481 unit tests, lint, tsc, build and 16 Playwright tests all passed with no failures to fix. | `speak-fixes` task 12 |
| 2026-12-02 | IDE | Specs | Added the pure KnockDetector with the Low, Medium and High sensitivity table, adaptive noise floor and 150 ms refractory period; lint, tests and tsc passed with no failures to fix. | `knock-input` task 1.1 |
| 2026-12-02 | IDE | Specs | Added the pure HelpKnockDetector that fires after 8 knocks with gaps under 600 ms; lint, tests and tsc passed with no failures to fix. | `knock-input` task 2.1 |
| 2026-12-02 | IDE | Specs | Added the microphone adapter (browser processing off, fftSize 2048, RMS level, resume for suspended contexts) and its fake; lint, tests and tsc passed with no failures to fix. | `knock-input` task 4.1 |
| 2026-12-02 | IDE | Specs | Added the knockEnabled and knockSensitivity settings with defaults and sanitising, and updated one settings test generator that the new fields broke; lint, tests and tsc then passed. | `knock-input` task 6.1 |
| 2026-12-02 | IDE | Specs | Added 11 unit tests for the KnockDetector covering one knock, ringing, quiet input, sensitivity changes and the frozen noise floor; lint, tests and tsc passed with no failures to fix. | `knock-input` task 1.2 |
| 2026-12-02 | IDE | Specs | Added 5 unit tests for the HelpKnockDetector covering 8 knocks at 599 ms gaps, a 600 ms gap restart and 1, 2 or 7 knocks never firing; lint, tests and tsc passed with no failures to fix. | `knock-input` task 2.2 |
| 2026-12-02 | IDE | Specs | Added the KnockSensor with status transitions, error mapping, the gesture prompt for a suspended audio context and the VITE_KNOCK_TEST_HOOK test hook; lint, tests and tsc passed with no failures to fix. | `knock-input` task 4.2 |
| 2026-12-02 | IDE | Specs | Added unit tests for the knock settings defaults, save and load round trip and invalid values; lint, tests and tsc passed with no failures to fix. | `knock-input` task 6.3 |
| 2026-12-02 | IDE | Specs | Added 19 English and Romanian strings for knock input, including the privacy line and the gesture prompt; lint, tests and tsc passed with no failures to fix. | `knock-input` task 6.4 |
| 2026-12-02 | IDE | Specs | Added a fast-check property test showing that one knock with decaying ringing gives exactly one pulse at any sensitivity; it passed 150 runs, and lint, tests and tsc passed with no failures to fix. | `knock-input` task 1.3 |
| 2026-12-02 | IDE | Specs | Added 40 unit tests for the microphone adapter and knock sensor, covering constraints, fftSize 2048, cleanup, errors, the suspended context and the test hook flag; lint, tests and tsc passed with no failures to fix. | `knock-input` task 4.3 |
| 2026-12-02 | IDE | Specs | Added the App_Sound activity tracker with a 300 ms guard and hooked it into speech, sounder clicks and the alarm bell; lint, tests and tsc passed with no failures to fix. | `knock-input` task 5.1 |
| 2026-12-02 | IDE | Specs | Added the knock input fieldset to the Settings panel with the toggle, privacy line, sensitivity, level meter, counter and a polite live status region; lint, tests and tsc passed with no failures to fix. | `knock-input` task 6.5 |
| 2026-12-02 | IDE | Specs | Let the phrase scanner select on pulse events and replaced an old test that expected pulses to be ignored; lint, tests and tsc then passed. | `knock-input` task 7.1 |
| 2026-12-02 | IDE | Specs | Added a fast-check property test showing that n knocks at least 250 ms apart give exactly n pulses; it passed 150 runs, and lint, tests and tsc passed with no failures to fix. | `knock-input` task 1.4 |
| 2026-12-02 | IDE | Specs | Applied the sound guard in the knock sensor so levels during app sound and for 300 ms after are dropped and a fresh rising edge is required; lint, tests and tsc passed with no failures to fix. | `knock-input` task 5.2 |
| 2026-12-02 | IDE | Specs | Added 9 component tests for the knock controls in the Settings panel, including error messages, the gesture prompt and en and ro key parity; lint, tests and tsc passed with no failures to fix. | `knock-input` task 6.6 |
| 2026-12-02 | IDE | Specs | Added the knock hint on the Yes/No screen, shown only while knock input is on; lint and tests passed, and the tsc failure it reported belonged to task 7.2. | `knock-input` task 7.4 |
| 2026-12-02 | IDE | Specs | Routed knock events in the signal router (Help rule on every screen, Yes/No, Phrases, Spell ignored); the post-task hook caught a tsc error from a test event missing channel, which was fixed before lint, tests and tsc passed. | `knock-input` task 7.2 |
| 2026-12-02 | IDE | Specs | Added a fast-check property test showing that noise at or below the onset threshold gives no knocks at any sensitivity; it passed 150 runs, and lint, tests and tsc passed with no failures to fix. | `knock-input` task 1.5 |
| 2026-12-02 | IDE | Specs | Added a fast-check property test showing that Yes/No answers of 1 or 2 knocks never raise Help at any settle time; it passed 200 runs, and lint, tests and tsc passed with no failures to fix. | `knock-input` task 2.4 |
| 2026-12-02 | IDE | Specs | Added fast-check property tests showing that no knock is counted inside a sound guard window and a sound still loud after the guard needs a fresh rising edge; lint, tests and tsc passed with no failures to fix. | `knock-input` task 5.3 |
| 2026-12-02 | IDE | Specs | Added router tests for knock Yes/No, phrase selection and the 8-knock Help rule, plus a fast-check property that the Spell screen ignores knocks except for Help; lint, tests and tsc passed with no failures to fix. | `knock-input` task 7.5 |
| 2026-12-02 | IDE | Specs | Wired the knock sensor into the app and removed a switch-only filter that made Yes/No drop knocks; a second pass added the listening prompt on every screen, and lint, 588 tests and tsc then passed. | `knock-input` task 7.3 |
| 2026-12-02 | IDE | Specs | Set VITE_KNOCK_TEST_HOOK=1 only for the e2e build and added a CI check that the GitHub Pages build does not contain the knock test hook; lint, tests and tsc passed with no failures to fix. | `knock-input` task 7.7 |
| 2026-12-02 | IDE | Specs | Checkpoint run: lint, 588 tests and tsc all passed with no fixes needed. | `knock-input` task 3 |
| 2026-12-02 | IDE | Specs | Added the tapSpellingEnabled setting, off by default, with a Settings toggle and en and ro strings; lint, tests and tsc passed with no failures to fix. | `knock-input` task 9.1 |
| 2026-12-02 | IDE | Specs | Routed knocks to the TapDecoder on the Spell screen when tap spelling is on, using its own 8-knock HELP instead of the 600 ms rule so T, Y, Z and SPEAK never raise the alarm; lint, 596 tests and tsc passed with no failures to fix. | `knock-input` task 9.2 |
| 2026-12-02 | IDE | Specs | Added the 5x5 TapGrid component with numbered rows and columns and current row and column marked by outline and text; lint, tests and tsc passed with no failures to fix. | `knock-input` task 9.3 |
| 2026-12-02 | IDE | Specs | Showed the tap grid on the Spell screen when knock input and tap spelling are on, with row and column highlights driven through a new spell-bus progress channel; lint, 598 tests and tsc passed with no failures to fix. | `knock-input` task 9.4 |
| 2026-12-02 | IDE | Specs | Added tap spelling tests, including T, Y, Z and SPEAK with a 500 ms row-column pause never raising Help and an e2e letter test; the e2e run showed the Chromium fake mic beeps counted as knocks, so the spec now uses a silent WAV, and lint, 611 tests and tsc passed. | `knock-input` task 9.5 |
| 2026-12-02 | IDE | Specs | Added a fast-check property test showing that with tap spelling on, Help is raised only by a group of 8 or more knocks; it passed 150 runs, and lint, tests and tsc passed with no failures to fix. | `knock-input` task 9.6 |
## Highlights for the write-up
- **Spec-driven vs. vibe coding:**
- **What property-based testing caught:**
- **Hooks that saved time:**
- **Custom agents:**
- **MCP (Playwright, Context7):**
- **IDE vs. CLI:**

## Manual verification (speak-app task 8.1)

Date: 2026-11-30. Tool: Playwright MCP server, Chromium, fresh profile, keyboard input only, `npm run build` then `npm run preview` at `http://localhost:4173/spirit-telegraph/`. `speechSynthesis.speak` was replaced in the page to record the spoken text.

| # | Flow | Steps | Result |
|---|------|-------|--------|
| 1 | Spell HELLO and SPEAK (R14.1) | Space down/up with dot 100 ms and dash 300 ms: `....` `.` `.-..` `.-..` `---`, then SPEAK `.-.-.` | Pass. Message display showed HELLO and speech received "HELLO". |
| 2 | Yes/No (R14.2) | Yes/No tab, one 100 ms press, then New question, Enter in the question field, two presses 300 ms apart | Pass. One press showed YES and spoke "Yes". Two presses showed NO and spoke "No". |
| 3 | Help alarm (R14.3) | Held Space 3.2 s on Yes/No, released, then tried a 1 s hold and a 2.2 s hold | Pass. Not open at 2.5 s, open at 3.2 s. The opening press and the 1 s hold did not close it. The 2.2 s hold closed it and focus returned to the Telegraph key. |
| 4 | Phrase (R14.4) | Phrases tab, one Space press | Pass. "I'm in pain" was spoken and shown. |
| 5 | Keyboard-only navigation (R14.5) | Shift+Tab to the tab bar, ArrowRight/ArrowLeft, Enter or Space on each tab; Tab to Settings and Close settings with Enter | Pass. Spell, Yes/No and Phrases were all reachable and active, and focus moved to the Telegraph key on each. |

Defect found and fixed: the browser requested `/favicon.ico` and got a 404 console error. Added `<link rel="icon" href="data:," />` to `index.html`. After rebuilding, the page loads with no console errors and flow 1 passed again (the saved draft was restored, so the message read "HELLO HELLO").

Notes: after "New question" focus goes to the question field by design, so Enter is needed to return to the key. The preview server was stopped afterwards.
