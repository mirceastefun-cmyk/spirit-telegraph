# Implementation Plan: knock-input

## Overview

Adds the Knock channel in TypeScript, sized for one evening. Order: pure knock detector and its properties, pure help-knock detector, microphone adapter and sensor, sound guard, settings/store/i18n, screen wiring (Yes/No, Phrases, Help alarm, Spell ignore), and last an optional tap-code spelling group with the visible 5×5 grid.

Each leaf task is one commit. The suggested Conventional Commit message is on the line starting with "Commit:". Tests live next to the code (`x.test.ts`, `x.property.test.ts`). Property tests (fast-check, 100 to 200 runs, under 2 seconds, seed printed on failure, clock passed as a number) are optional and marked `*`. Unit tests are not optional, except in group 9. All of group 9 is optional and can be skipped without affecting groups 1 to 8.

## Tasks

- [x] 1. Core knock detector (`src/core/knock`)
  - [x] 1.1 Implement `KnockDetector`
    - Create `src/core/knock/knock-detector.ts` with `Sensitivity`, `SENSITIVITY_TABLE` (low 6, medium 4, high 2.5), `MINIMUM_LEVEL`, 150 ms refractory period, EMA noise floor held during a knock, rising-edge check, `setSensitivity`, `threshold` getter. TSDoc names knock-input R3.x. Export from `src/core/index.ts`.
    - Pure: no timers, no `Date.now()`, no randomness.
    - Commit: `feat(knock): pure onset detector with sensitivity table (knock-input task 1.1)`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 4.3, 4.4_

  - [x] 1.2 Write unit tests for `KnockDetector`
    - File: `src/core/knock/knock-detector.test.ts`. Cover single knock, ringing inside refractory, quiet input below Minimum_Level, mid-stream sensitivity change, noise floor frozen during a knock.
    - Commit: `test(knock): unit tests for knock detector (knock-input task 1.2)`
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.6, 3.7, 4.4_

  - [x]* 1.3 Write property test for one knock with ringing
    - **Property 1: One knock, with or without ringing, yields exactly one Knock_Event**
    - File: `src/core/knock/knock-detector.ringing.property.test.ts`
    - Commit: `test(knock): property one knock yields one event (knock-input task 1.3)`
    - **Validates: Requirements 3.1, 3.2, 3.3, 12.1**

  - [x]* 1.4 Write property test for separated knocks
    - **Property 2: Well-separated knocks yield one event each**
    - File: `src/core/knock/knock-detector.count.property.test.ts`
    - Commit: `test(knock): property n knocks yield n events (knock-input task 1.4)`
    - **Validates: Requirements 3.1, 12.2**

  - [x]* 1.5 Write property test for sub-threshold noise
    - **Property 3: Sub-threshold noise never knocks**
    - File: `src/core/knock/knock-detector.noise.property.test.ts`
    - Commit: `test(knock): property quiet noise yields no events (knock-input task 1.5)`
    - **Validates: Requirements 3.4, 3.7, 12.3**

  - [ ]* 1.6 Write property test for the threshold formula
    - **Property 4: Onset_Threshold is the larger of Minimum_Level and scaled Noise_Floor, for any Sensitivity**
    - File: `src/core/knock/knock-detector.threshold.property.test.ts`
    - Commit: `test(knock): property threshold formula (knock-input task 1.6)`
    - **Validates: Requirements 3.4, 3.5, 3.6, 4.4**

  - [ ]* 1.7 Write property test for determinism
    - **Property 5: KnockDetector is deterministic**
    - File: `src/core/knock/knock-detector.determinism.property.test.ts`
    - Commit: `test(knock): property detector determinism (knock-input task 1.7)`
    - **Validates: Requirements 3.8, 12.4**

- [x] 2. Help-knock detector (`src/core/commands`)
  - [x] 2.1 Implement `HelpKnockDetector`
    - Create `src/core/commands/help-knock-detector.ts`: `feed(t): boolean`, 8 knocks, gap under 600 ms continues the run, gap of 600 ms or more restarts the count at 1. Export from `src/core/index.ts`.
    - Commit: `feat(commands): help-knock detector, 8 quick knocks (knock-input task 2.1)`
    - _Requirements: 11.1, 11.2, 11.5_

  - [x] 2.2 Write unit tests for `HelpKnockDetector`
    - File: `src/core/commands/help-knock-detector.test.ts`. Cover exactly 8 at 599 ms gaps, a 600 ms gap restarting the run, 7 knocks never firing, 1 and 2 knocks never firing.
    - Commit: `test(commands): unit tests for help-knock detector (knock-input task 2.2)`
    - _Requirements: 11.1, 11.2, 11.6_

  - [ ]* 2.3 Write property test for the 8-knock rule
    - **Property 9: Help_Knock_Detector reports the rule as met if and only if the current run has reached 8**
    - File: `src/core/commands/help-knock-detector.rule.property.test.ts`
    - Commit: `test(commands): property help-knock rule (knock-input task 2.3)`
    - **Validates: Requirements 11.1, 11.2, 12.5**

  - [x]* 2.4 Write property test that Yes/No knocks never raise Help
    - **Property 10: Answering Yes/No by knock never raises Help**
    - File: `src/core/commands/help-knock-detector.yesno.property.test.ts`
    - Commit: `test(commands): property 1 or 2 knocks never raise help (knock-input task 2.4)`
    - **Validates: Requirements 11.6**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Microphone adapter and knock sensor (`src/sensors`)
  - [x] 4.1 Add `MicrophoneAdapter`, real implementation and fake
    - Create `src/sensors/microphone.ts` with `KnockStatus`, `MicErrorReason`, `MicrophoneAdapter`, `createMicrophoneAdapter()` (`getUserMedia` with echoCancellation, noiseSuppression, autoGainControl all `false`; `AnalyserNode` with `fftSize` 2048, one `getFloatTimeDomainData` read per animation frame; Level is the RMS over the whole 2048-sample time-domain buffer, range 0..1; `stop()` stops every track and cancels the loop; `ended` calls `onEnded`). Reuse `AudioContextLike` from `src/output/audio-types.ts`.
    - Add `contextState` (`'running' | 'suspended'`) and `resume(): Promise<AudioContextState>` to `MicrophoneAdapter`. The real `start()` calls `resume()` after creating the context and records the state.
    - Create `src/sensors/test-fakes/microphone.ts` with a fake that lets tests inject levels, has a configurable initial `contextState` (default `'running'`), and whose `resume()` returns `'running'` only after the test calls `allowResume()`.
    - Commit: `feat(sensors): microphone adapter with fake (knock-input task 4.1)`
    - _Requirements: 5.5, 5.6, 7.1, 7.2, 7.3, 7.4_

  - [x] 4.2 Implement `KnockSensor` and the test hook
    - Create `src/sensors/knock.ts`: `createKnockSensor` with `start()` / `stop()`, status transitions `off` → `starting` → `listening` / `error`, `DOMException` name to `MicErrorReason` mapping, `unsupported` check before `getUserMedia`, no automatic retry from `error`, emits `{ type: 'pulse', source: 'knock', channel: 0, t }`, `onLevel` for the meter, event count for the counter.
    - Autoplay handling: add optional `onNeedsGesture` and `gestureTarget` (default `window`) options. After `adapter.start()` resolves, if `contextState` is `'suspended'` the sensor calls `adapter.resume()`. If still suspended it calls `onNeedsGesture(true)` and adds one-shot `keydown` and `pointerdown` listeners. On the first such event it calls `resume()`. Once running it removes both listeners, calls `onNeedsGesture(false)` and sets status `listening`. If still suspended the listeners stay for the next interaction. `stop()` removes the listeners and clears the message. Suspended is not an error and needs no retry.
    - Create `src/sensors/test-fakes/knock-test-hook.ts` exposing `window.__spiritTelegraphKnockTestHook` with `injectLevel` and `injectKnock`. Install it only when `import.meta.env.VITE_KNOCK_TEST_HOOK === '1'` (not by `MODE`), so the deploy build drops it as dead code.
    - Commit: `feat(sensors): knock sensor, autoplay resume and test hook (knock-input task 4.2)`
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.2, 2.3, 2.4, 5.3, 6.4, 7.5, 7.6_

  - [x] 4.3 Write unit tests for the microphone adapter and sensor
    - Files: `src/sensors/microphone.test.ts`, `src/sensors/knock.test.ts`. Cover the `getUserMedia` constraints, `fftSize` 2048, one read per frame, Level equal to the RMS of the whole buffer, track cleanup on stop and unmount, status transitions, error reasons, and no retry until the user restarts.
    - Autoplay cases with the fake: a context that resumes at once goes straight to `listening`; a suspended context calls `onNeedsGesture(true)`, then the first `keydown` or `pointerdown` (after `allowResume()`) resumes it, sets `listening` and calls `onNeedsGesture(false)`; a gesture before `allowResume()` keeps the listeners; both listeners are removed after resume; `stop()` while waiting removes both listeners and clears the message.
    - Test hook cases: `__spiritTelegraphKnockTestHook` is absent when `VITE_KNOCK_TEST_HOOK` is unset and present when it is `'1'` (use `vi.stubEnv`).
    - Commit: `test(sensors): unit tests for microphone adapter and knock sensor (knock-input task 4.3)`
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.2, 2.3, 2.4, 6.4, 7.2, 7.3, 7.4, 7.5, 7.6_

- [x] 5. Sound guard
  - [x] 5.1 Add an App_Sound activity tracker
    - Create a small tracker in `src/output` (for example `sound-activity.ts`) with `markStart()`, `markEnd(t)`, and `isPlaying()`. Call it from the speech adapter, the sounder and the alarm so speech, clicks and the Help alarm all count as App_Sound. The clock is injected.
    - Commit: `feat(output): track app sound activity (knock-input task 5.1)`
    - _Requirements: 8.1, 8.2, 8.4_

  - [x] 5.2 Apply the Sound_Guard in `KnockSensor`
    - In `src/sensors/knock.ts` drop Levels (do not pass them to the detector) while sound plays and for 300 ms after, using the injected time. A fresh rising edge is then required by the detector's own state.
    - Commit: `feat(knock): sound guard discards own sound (knock-input task 5.2)`
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

  - [x]* 5.3 Write property test for the Sound_Guard
    - **Property 7: The Sound_Guard discards every Level inside its window and demands a fresh rising edge after**
    - File: `src/sensors/knock.guard.property.test.ts`
    - Commit: `test(knock): property sound guard window (knock-input task 5.3)`
    - **Validates: Requirements 8.1, 8.2, 8.3**

  - [ ]* 5.4 Write property test for the Knocks_Counter
    - **Property 8: The Knocks_Counter equals the number of Knock_Events emitted**
    - File: `src/sensors/knock.counter.property.test.ts`
    - Commit: `test(knock): property counter equals events (knock-input task 5.4)`
    - **Validates: Requirements 5.3**

- [x] 6. Settings, store and i18n
  - [x] 6.1 Add knock settings to `Settings`, defaults and sanitising
    - In `src/app/storage-adapter.ts` add `knockEnabled` (default `false`) and `knockSensitivity` (default `'medium'`) to `Settings`, `DEFAULT_SETTINGS` and `sanitiseSettings`, using the same pattern as `twoSwitchMode`. Wire setters in `src/app/store.ts`.
    - Commit: `feat(settings): knockEnabled and knockSensitivity (knock-input task 6.1)`
    - _Requirements: 1.2, 1.7, 1.8, 4.2, 4.5, 4.6_

  - [ ]* 6.2 Write property test for invalid persisted knock settings
    - **Property 6: Invalid persisted knock settings fall back to their defaults**
    - File: `src/app/storage-adapter.knock.property.test.ts`
    - Commit: `test(settings): property knock settings fallback (knock-input task 6.2)`
    - **Validates: Requirements 1.8, 4.6**

  - [x] 6.3 Write unit tests for knock settings
    - Extend `src/app/storage-adapter.test.ts` and `src/app/store.test.ts`: defaults, save then load round trip for both settings, invalid values.
    - Commit: `test(settings): unit tests for knock settings (knock-input task 6.3)`
    - _Requirements: 1.2, 1.7, 1.8, 4.2, 4.5, 4.6_

  - [x] 6.4 Add English and Romanian strings
    - Add keys to `src/i18n/en.json` and `src/i18n/ro.json` for the toggle label, privacy line, each status, error messages (denied with how to allow, not found, unsupported, ended), sensitivity options, level meter, knocks counter, and the Yes/No knock hint.
    - Add `knock.needsGesture`: en "Press any key or tap the screen to start listening", ro "Apasă orice tastă sau atinge ecranul pentru a începe ascultarea".
    - Commit: `feat(i18n): knock input strings in en and ro (knock-input task 6.4)`
    - _Requirements: 5.4, 6.1, 6.2, 6.3, 6.4, 9.5_

  - [x] 6.5 Add knock controls to `SettingsPanel`
    - In `src/app/SettingsPanel.tsx` add the Knock_Input toggle with Knock_Message (text, 7:1 contrast), privacy line, Sensitivity `SelectField`, Level_Meter with numeric Level and threshold, Knocks_Counter, and an `aria-live="polite"` status region. Show the `knock.needsGesture` message in the status area while a `needsGesture` prop or store flag is true. Targets at least 48×48 px. All text from i18n.
    - Commit: `feat(settings): knock controls in settings panel (knock-input task 6.5)`
    - _Requirements: 1.1, 1.9, 1.10, 4.1, 5.1, 5.2, 5.4, 6.2, 6.3, 6.4, 6.5_

  - [x] 6.6 Write component tests for the knock controls
    - Extend `src/app/SettingsPanel.test.tsx`: toggle calls start and stop, message shown for each error reason, `knock.needsGesture` shown while the flag is true and cleared when it is false, meter and counter visible only while on, live region announces status changes, every new i18n key exists in both languages.
    - Commit: `test(settings): component tests for knock controls (knock-input task 6.6)`
    - _Requirements: 1.1, 1.9, 4.1, 5.1, 5.2, 6.1, 6.2, 6.3, 6.4_

- [ ] 7. Screen wiring (Yes/No, Phrases, Help alarm, Spell ignore)
  - [x] 7.1 Let `Scanner` accept knock pulses
    - In `src/app/scanner.ts` extend the `feed` guard to `event.type === 'down' || event.type === 'pulse'`. Add a case to `src/app/scanner.test.ts`.
    - Commit: `feat(phrases): scanner accepts knock pulses (knock-input task 7.1)`
    - _Requirements: 10.1_

  - [x] 7.2 Route knock events in `SignalRouter`
    - In `src/app/signal-router.ts` add `helpKnockDetector` and `onHelpKnockRule` to deps. For `source: 'knock'`: feed the help detector first on every screen (even if blocked), then route to the existing `YesNoDecoder` on `yesno`, to the scanner on `phrases`, and ignore on `spell`. Keep `tick` delivery for `YesNoDecoder`. Switch events stay unchanged.
    - Commit: `feat(app): route knock events and help-knock rule (knock-input task 7.2)`
    - _Requirements: 9.1, 9.2, 9.4, 10.1, 10.2, 11.3, 11.6_

  - [x] 7.3 Wire the sensor into the app
    - In `src/app/use-signal-input.ts` (and `App.tsx` as needed) create the `KnockSensor` from `knockEnabled` and `knockSensitivity`, feed its events to the router, start on load when `knockEnabled` is true, turn the toggle off on `error`, stop on unmount. Pass `onHelpKnockRule` to `openHelp()`. Use the shared sound tracker for `isSoundPlaying`. Wire `onNeedsGesture` to the flag that shows `knock.needsGesture` in the Settings_Panel status area (and on the Spell, Yes/No and Phrases screens).
    - Commit: `feat(app): wire knock sensor into signal pipeline (knock-input task 7.3)`
    - _Requirements: 1.3, 1.5, 1.6, 2.1, 2.2, 8.1, 9.1, 11.3, 11.4_

  - [x] 7.4 Show the knock hint on the Yes/No screen
    - In `src/app/YesNoScreen.tsx` show the "1 knock = YES, 2 knocks = NO" hint from i18n while `knockEnabled` is true. Answers keep using the existing Answer_Bus path.
    - Commit: `feat(yesno): knock hint on yes/no screen (knock-input task 7.4)`
    - _Requirements: 9.3, 9.5_

  - [x] 7.5 Write router and screen tests
    - Extend `src/app/signal-router.test.ts`, `src/app/YesNoScreen.test.tsx`, `src/app/PhraseBoard.test.tsx`, `src/app/HelpAlarm.test.tsx`. Cover: 1 knock gives YES and 2 give NO after the tick, phrase selected by knock, 8 quick knocks open Help on every screen, 1 or 2 knocks never do, and the hint appears only when knock is on.
    - Include **Property 11: Spell screen without Tap_Spelling ignores Knock_Events except for Help**, as a fast-check test in `src/app/signal-router.knock.property.test.ts` (optional if time is short).
    - Commit: `test(app): router and screen tests for knock input (knock-input task 7.5)`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 10.1, 10.2, 11.3, 11.4, 11.6_

  - [x] 7.7 Enable the test hook for e2e builds only
    - In `scripts/e2e-server.mjs` pass `env: { ...process.env, VITE_KNOCK_TEST_HOOK: '1' }` to the spawned `npm run build` (`spawnSync` or equivalent). No bash-style `VAR=1 cmd` prefix, so it works in PowerShell.
    - Add `VITE_KNOCK_TEST_HOOK?: string` to `ImportMetaEnv` in `src/vite-env.d.ts` (create or extend it) if not already typed.
    - Add a build check (for example `scripts/check-no-test-hook.mjs` run by a Vitest test, or a Vitest test that runs a normal build into a temp `outDir` without the flag) asserting that no file in the normal GitHub Pages build output contains `__spiritTelegraphKnockTestHook`. Confirm `.github/workflows/deploy.yml` does not set the flag.
    - Commit: `test(e2e): enable knock test hook for e2e build only (knock-input task 7.7)`
    - _Requirements: 7.5, 7.6_

  - [ ] 7.6 Add an end-to-end smoke test using the test hook
    - File: `tests/e2e/knock-input.spec.ts`. Depends on 7.7, which builds the e2e bundle with the hook. Inject knocks through `window.__spiritTelegraphKnockTestHook`: one knock shows YES, two show NO, 8 quick knocks raise the Help alarm. Run axe on the Settings panel with knock on.
    - Commit: `test(e2e): knock yes/no and help smoke test (knock-input task 7.6)`
    - _Requirements: 7.5, 9.1, 9.2, 11.3_

- [~] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Optional: tap-code spelling with the 5×5 grid (skip this whole group if time runs out)
  - [x]* 9.1 Add the Tap_Spelling setting and toggle
    - Add `tapSpellingEnabled` (default `false`, invalid values fall back to `false`) to `Settings`, sanitising, store, `SettingsPanel` toggle, and en/ro strings.
    - Commit: `feat(settings): tap spelling toggle (knock-input task 9.1)`
    - _Requirements: 13.1, 13.8_

  - [x]* 9.2 Route knock events to `TapDecoder` on the Spell screen
    - In `src/app/signal-router.ts` create a `TapDecoder` next to the Morse decoder. When `tapSpellingEnabled` and the screen is `spell`, feed knock events to it, call its `tick` with the clock time, and publish returned characters and commands on the Spell_Bus. When off, keep ignoring knocks (except for Help).
    - Help rule: on the Spell screen with `tapSpellingEnabled`, do NOT feed `helpKnockDetector` (its 600 ms rule would fire on T = 4+4, Y = 5+4, Z = 5+5, SPEAK = 6+3). Instead, when the `TapDecoder` returns `{ kind: 'command', name: 'HELP' }` (8 or more knocks in one group), call the same `onHelpKnockRule` (wired to `openHelp`) and do not publish that token on the Spell_Bus. On all other screens, and on the Spell screen with tap spelling off, keep the 600 ms `helpKnockDetector` as is.
    - Commit: `feat(app): route knocks to tap decoder when enabled (knock-input task 9.2)`
    - _Requirements: 11.3, 11.7, 13.1, 13.2, 13.7, 13.9, 13.10, 13.11, 13.12_

  - [x]* 9.3 Build the `TapGrid` component
    - Create `src/app/TapGrid.tsx` (and CSS in `app.css` using theme tokens): 5×5 grid with row numbers 1 to 5 and column numbers 1 to 5 as text, current row and column marked with an outline and a text marker as well as colour, accessible name, readable from across the room, no flashing.
    - Commit: `feat(spell): tap grid component (knock-input task 9.3)`
    - _Requirements: 13.3, 13.4, 13.5_

  - [x]* 9.4 Show the grid on `SpellScreen` and feed the composer
    - In `src/app/SpellScreen.tsx` render `TapGrid` when `tapSpellingEnabled`, drive its row and column highlight from decoder progress, and append returned characters to the Composer and update the Suggestion_List through the existing Spell_Bus path.
    - Commit: `feat(spell): tap grid on spell screen with composer wiring (knock-input task 9.4)`
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.6_

  - [x]* 9.5 Write tests for tap-code spelling
    - Files: `src/app/TapGrid.test.tsx`, additions to `src/app/signal-router.test.ts` and `src/app/SpellScreen.test.tsx`, and a case in `tests/e2e/knock-input.spec.ts`. Cover the setting default and persistence, row and column highlight with text markers, a letter appended after row and column knocks, and no grid when the setting is off.
    - Help routing test in `src/app/signal-router.test.ts`: with tap spelling on, T (4+4), Y (5+4), Z (5+5) and SPEAK (6+3), knocked with 200 ms between knocks in a group and a 500 ms pause between row and column (the default TapDecoder separates groups at 400 ms, so 500 ms works), never raise Help. 8 knocks in one group at 200 ms raise Help exactly once. With tap spelling off, 8 quick knocks still raise Help through the 600 ms rule.
    - Commit: `test(spell): tap spelling and grid tests (knock-input task 9.5)`
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 13.12_

  - [x]* 9.6 Write property test for Help with tap spelling on
    - **Property 12: With Tap_Spelling on, Help is raised only by a group of 8 or more knocks**
    - File: `src/app/signal-router.tap-help.property.test.ts`
    - Commit: `test(spell): property tap spelling raises help only on 8+ knocks (knock-input task 9.6)`
    - **Validates: Requirements 13.9, 13.10, 13.11**

- [~] 10. Final checkpoint - Ensure all tests pass
  - Run `npm test`, `npm run lint` and `npm run build`. Ensure all pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional. Group 9 is entirely optional and independent of groups 1 to 8.
- Property tests validate the numbered properties in `design.md`. Each one lives in its own file so they can run in parallel.
- No new dependencies are added.
- Task 7.7 is numbered after 7.6 but runs before it (the e2e spec needs the hook build).
- Sub-tasks 4.3 and 5.x depend on `src/sensors/knock.ts`, so they run after it exists.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "4.1", "6.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "2.2", "2.3", "2.4", "4.2", "6.2", "6.3", "6.4"] },
    { "id": 2, "tasks": ["4.3", "5.1", "6.5", "7.1"] },
    { "id": 3, "tasks": ["5.2", "6.6", "7.2", "7.4"] },
    { "id": 4, "tasks": ["5.3", "5.4", "7.3", "7.5"] },
    { "id": 5, "tasks": ["7.7"] },
    { "id": 6, "tasks": ["7.6"] },
    { "id": 7, "tasks": ["9.1"] },
    { "id": 8, "tasks": ["9.2", "9.3"] },
    { "id": 9, "tasks": ["9.4"] },
    { "id": 10, "tasks": ["9.5", "9.6"] }
  ]
}
```
