# Requirements Document

## Introduction

`knock-input` adds the Knock channel to the Spirit Telegraph App. The microphone listens for knocks on a table or a bed rail, and each knock becomes one `pulse` SignalEvent with `source: 'knock'` and `channel: 0`. The existing Signal_Router sends those events to the existing `YesNoDecoder` (1 knock = YES, 2 knocks = NO), to the Phrase_Board (a knock acts like a switch press), to a new pure Help_Knock_Detector (8 or more quick knocks raise the Help_Alarm on every Screen, except the Spell_Screen with Tap_Spelling on, where the TapDecoder's HELP command does it) and, in the final optional requirement, to the existing `TapDecoder` for tap-code spelling.

The feature reuses the `signal-core` types and the `speak-app` Signal_Router, Answer_Bus, Spell_Bus, Store, Settings_Panel, Storage_Adapter, Help_Alarm and the English and Romanian i18n files. It does not redefine them. Audio is analysed on the device and is never recorded, stored or sent anywhere.

Out of scope: Blink input, recording or playback of microphone audio, and end-to-end tests that use a real microphone (tests use a Test_Hook).

## Glossary

- **App**: The Spirit Telegraph single-page web application.
- **Store**: The Zustand store that holds settings, phrases, draft and message history.
- **Storage_Adapter**: The adapter that reads and writes `localStorage` inside try/catch.
- **Settings_Panel**: The panel holding all user-configurable options.
- **Signal_Router**: The existing `speak-app` module that sends SignalEvents to the decoders of the active Screen.
- **Answer_Bus**: The existing publish/subscribe channel that carries Yes/No answers to the Yes_No_Screen.
- **Spell_Bus**: The existing publish/subscribe channel that carries decoded characters and commands to the Spell_Screen.
- **Yes_No_Screen**: The Screen that shows the question, the answer and the answer history.
- **Spell_Screen**: The Screen on which the user spells messages.
- **Phrases_Screen**: The Screen that shows the Phrase_Board.
- **Phrase_Board**: The existing phrase list in which one phrase is marked by scanning and a switch press selects the marked phrase.
- **Help_Alarm**: The existing audible and visual alarm raised by the Help command.
- **Help_Knock_Detector**: A pure function or state machine in `src/core/commands` that consumes Knock_Events and reports when the Help_Knock_Rule is met.
- **Help_Knock_Rule**: 8 or more consecutive Knock_Events in which each gap between consecutive knocks is under 600 ms.
- **YesNoDecoder**: The `signal-core` decoder that turns 1 pulse into YES and 2 pulses into NO.
- **TapDecoder**: The `signal-core` decoder that turns knock pulses into tap-code characters and commands.
- **Knock_Input**: The Settings_Panel toggle labelled "Knock input (microphone)" and the Store setting `knockEnabled`.
- **Knock_Sensor**: The sensor in `src/sensors` that reads the microphone through a Microphone_Adapter and emits Knock_Events.
- **Knock_Detector**: The pure function or state machine in `src/core` that turns a sequence of timestamped Levels into Knock_Events.
- **Microphone_Adapter**: A small interface that wraps `getUserMedia` and Web Audio so that tests can replace the microphone with a fake.
- **Knock_Event**: A SignalEvent with `type: 'pulse'`, `source: 'knock'` and `channel: 0`.
- **Level**: The short-window loudness of the microphone signal, as a number from 0 to 1.
- **Noise_Floor**: The running estimate of the background Level, adapted while no knock is in progress.
- **Sensitivity**: The Store setting `knockSensitivity` with the values `low`, `medium` and `high`.
- **Sensitivity_Table**: The single constant that maps each Sensitivity to its multiplier: low 6, medium 4, high 2.5.
- **Minimum_Level**: A small absolute Level, defined once as a constant, below which no knock is detected.
- **Onset_Threshold**: The larger of the Minimum_Level and the Noise_Floor times the multiplier of the current Sensitivity.
- **Refractory_Period**: The interval of 150 ms after a detected knock during which further onsets are ignored, so that ringing does not produce extra Knock_Events.
- **Sound_Guard**: The rule that discards microphone Levels while the App is making sound and for 300 ms afterwards.
- **App_Sound**: Any sound that the App produces: speech, the sounder click and the Help_Alarm sound.
- **Knock_Status**: The state of the Knock_Sensor, one of `off`, `starting`, `listening` or `error`.
- **Knock_Message**: The text next to the Knock_Input toggle that names the Knock_Status or the error reason.
- **Level_Meter**: The Settings_Panel indicator that shows the current Level with a numeric text value and the Onset_Threshold.
- **Knocks_Counter**: The Settings_Panel text "Knocks heard: N" that counts the Knock_Events since Knock_Input was turned on.
- **Test_Hook**: A function exposed only in builds made with `VITE_KNOCK_TEST_HOOK=1` (the e2e build) that injects Knock_Events or Levels without a microphone.
- **Tap_Spelling**: Spelling text on the Spell_Screen with the TapDecoder.
- **Tap_Grid**: The on-screen 5×5 letter grid used by Tap_Spelling.

## Requirements

### Requirement 1: Turn Knock input on and off

**User Story:** As a speaker who can only knock, I want to turn on the microphone from Settings, so that my knocks become input signals.

#### Acceptance Criteria

1. THE Settings_Panel SHALL show the Knock_Input toggle labelled "Knock input (microphone)" with the current Knock_Message.
2. THE Store SHALL default `knockEnabled` to `false`.
3. WHEN the user turns Knock_Input on, THE Knock_Sensor SHALL set Knock_Status to `starting` and request microphone permission through the Microphone_Adapter.
4. WHEN the Microphone_Adapter reports that the microphone stream is running, THE Knock_Sensor SHALL set Knock_Status to `listening`.
5. WHEN the user turns Knock_Input off, THE Knock_Sensor SHALL stop every microphone track, release the audio resources and set Knock_Status to `off`.
6. WHEN the Settings_Panel unmounts or the App unloads, THE Knock_Sensor SHALL stop every microphone track.
7. WHEN the user changes Knock_Input, THE Storage_Adapter SHALL persist `knockEnabled`.
8. IF the persisted `knockEnabled` is absent or invalid, THEN THE Store SHALL use `false`.
9. THE Settings_Panel SHALL announce each change of Knock_Status in an `aria-live="polite"` region.
10. THE Knock_Input toggle SHALL be at least 48 by 48 px and operable with a single switch.

### Requirement 2: Restart on load and errors

**User Story:** As a speaker who reloads the page, I want the microphone to restart on its own when Knock input was on, so that I do not need help to continue.

#### Acceptance Criteria

1. WHEN the App loads and the persisted `knockEnabled` is true, THE Knock_Sensor SHALL request microphone access without user action.
2. IF microphone access fails, THEN THE Knock_Sensor SHALL set Knock_Status to `error`, show the Knock_Input toggle as off and release the audio resources.
3. IF Knock_Status is `error`, THEN THE Knock_Sensor SHALL request microphone access again only after the user turns Knock_Input on.
4. IF the microphone stream ends while Knock_Status is `listening`, THEN THE Knock_Sensor SHALL set Knock_Status to `error` and release the audio resources.

### Requirement 3: One knock, one signal

**User Story:** As a speaker, I want one knock to produce exactly one signal, so that my Yes and No answers are read correctly.

#### Acceptance Criteria

1. WHEN the Level rises from at or below the Onset_Threshold to above the Onset_Threshold and the Refractory_Period is not running, THE Knock_Detector SHALL emit one Knock_Event whose `t` is the capture time of the Level in milliseconds.
2. WHEN the Knock_Detector emits a Knock_Event, THE Knock_Detector SHALL start the Refractory_Period of 150 ms.
3. WHILE the Refractory_Period is running, THE Knock_Detector SHALL ignore further onsets, so that one knock with ringing yields exactly one Knock_Event.
4. THE Knock_Detector SHALL compute the Onset_Threshold as the larger of the Minimum_Level and the Noise_Floor times the multiplier from the Sensitivity_Table.
5. WHILE no knock is in progress, THE Knock_Detector SHALL update the Noise_Floor from the Level.
6. WHILE a knock is in progress, THE Knock_Detector SHALL hold the Noise_Floor unchanged.
7. IF the Level stays at or below the Minimum_Level, THEN THE Knock_Detector SHALL emit no Knock_Event.
8. THE Knock_Detector SHALL be a pure function of the Level samples, the timestamps and the Sensitivity, with no timers, no `Date.now()` and no randomness.

### Requirement 4: Sensitivity setting

**User Story:** As a caregiver, I want to set how sensitive the microphone is, so that the App works in a quiet room and in a noisy ward.

#### Acceptance Criteria

1. THE Settings_Panel SHALL show a Sensitivity control with the options Low, Medium and High.
2. THE Store SHALL default Sensitivity to `medium`.
3. THE Sensitivity_Table SHALL be the only place in the source code that defines the Sensitivity multipliers.
4. WHEN the user changes Sensitivity, THE Knock_Detector SHALL apply the new multiplier from the next Level sample, without restarting the microphone.
5. WHEN the user changes Sensitivity, THE Storage_Adapter SHALL persist `knockSensitivity`.
6. IF the persisted `knockSensitivity` is absent or not one of the three values, THEN THE Store SHALL use `medium`.

### Requirement 5: Settings feedback and privacy

**User Story:** As a caregiver, I want to see that the microphone hears the knocks and to know that nothing is recorded, so that I can tune the setup and trust it.

#### Acceptance Criteria

1. WHILE Knock_Status is `listening`, THE Level_Meter SHALL show the current Level and the Onset_Threshold with a numeric text value.
2. WHILE Knock_Input is on, THE Settings_Panel SHALL show the Knocks_Counter.
3. WHEN the Knock_Sensor emits a Knock_Event, THE Knocks_Counter SHALL increase by 1.
4. THE Settings_Panel SHALL show the text "Sound is analysed on this device and is never recorded or sent" next to the Knock_Input toggle.
5. THE App SHALL send no microphone data over the network.
6. THE Knock_Sensor SHALL keep audio samples only in the analysis buffer needed to compute the Level.

### Requirement 6: Bilingual microphone messages

**User Story:** As a caregiver, I want clear, respectful messages in English and Romanian when the microphone fails, so that I know what to fix.

#### Acceptance Criteria

1. THE App SHALL provide an English and a Romanian text for the Knock_Input label, the Sensitivity options, the Level_Meter, the Knocks_Counter, the privacy line, each Knock_Status and each Knock_Message reason in the i18n files.
2. IF microphone permission is denied, THEN THE Settings_Panel SHALL show a Knock_Message that states that permission was refused and how to allow the microphone in the browser.
3. IF no microphone is found, THEN THE Settings_Panel SHALL show a Knock_Message that states that no microphone was found.
4. IF the browser does not support `getUserMedia`, THEN THE Settings_Panel SHALL show a Knock_Message that states that the browser does not support the microphone and leave Knock_Input off.
5. THE Knock_Message colour SHALL meet a contrast ratio of at least 7:1 and THE Settings_Panel SHALL show the Knock_Message as text.

### Requirement 7: Microphone adapter

**User Story:** As a developer, I want a thin microphone adapter, so that knock detection is reliable and testable.

#### Acceptance Criteria

1. THE Microphone_Adapter SHALL be an interface with a real implementation and a fake implementation.
2. THE real Microphone_Adapter SHALL call `getUserMedia` with `echoCancellation`, `noiseSuppression` and `autoGainControl` all set to `false`.
3. THE real Microphone_Adapter SHALL read the AnalyserNode once per animation frame.
4. WHEN Knock_Input is turned off or the Knock_Sensor unmounts, THE real Microphone_Adapter SHALL stop every microphone track.
5. WHERE the build is made with the environment flag `VITE_KNOCK_TEST_HOOK=1` (set only by the e2e build script), THE App SHALL expose a Test_Hook that injects Knock_Events and feeds Levels at given timestamps.
6. WHERE the build is made without `VITE_KNOCK_TEST_HOOK=1` (including the GitHub Pages deploy build), THE App SHALL omit the Test_Hook from the built output.

### Requirement 8: Feedback-loop guard

**User Story:** As a speaker, I want the App to ignore its own sounds, so that the App never mistakes its voice, clicks or alarm for my knocks.

#### Acceptance Criteria

1. WHILE the App is playing App_Sound, THE Knock_Sensor SHALL discard microphone Levels.
2. WHEN App_Sound ends, THE Knock_Sensor SHALL keep discarding microphone Levels for 300 ms.
3. WHEN the Knock_Sensor resumes after the Sound_Guard, THE Knock_Detector SHALL require a new rising edge from at or below the Onset_Threshold before emitting a Knock_Event.
4. THE Sound_Guard SHALL use the injected clock time and no real timers in tests.

### Requirement 9: Yes/No by knocking

**User Story:** As a speaker, I want to answer Yes or No by knocking, so that I can reply to a question within a minute of opening the App.

#### Acceptance Criteria

1. WHEN the Yes_No_Screen is active and Knock_Status is `listening`, THE Signal_Router SHALL send each Knock_Event to the YesNoDecoder.
2. WHEN the YesNoDecoder returns an answer token from Knock_Events, THE Signal_Router SHALL publish the answer on the Answer_Bus.
3. WHEN the Yes_No_Screen receives an answer from the Answer_Bus, THE Yes_No_Screen SHALL show and speak the answer as it does for a switch answer.
4. WHILE the Yes_No_Screen is active, THE Signal_Router SHALL deliver the YesNoDecoder `tick` with the clock time, so that a single knock resolves to YES after the decoder's waiting window.
5. WHILE Knock_Input is on, THE Yes_No_Screen SHALL show a hint in English or Romanian that states that 1 knock means YES and 2 knocks mean NO.

### Requirement 10: Phrases and Spell screens

**User Story:** As a speaker, I want my knock to choose a phrase, so that I can say common things with one knock.

#### Acceptance Criteria

1. WHEN the Phrases_Screen is active and a Knock_Event arrives, THE Phrase_Board SHALL select the marked phrase as it does for a switch press.
2. WHILE the Spell_Screen is active and Tap_Spelling is off, THE Signal_Router SHALL ignore Knock_Events, except for the Help_Knock_Detector.

### Requirement 11: Help alarm by knocking

**User Story:** As a speaker who cannot press a switch, I want a hard-to-trigger Help pattern by knocking, so that I can call for help from any Screen.

#### Acceptance Criteria

1. WHEN the Help_Knock_Detector receives 8 or more consecutive Knock_Events with each gap between consecutive knocks under 600 ms, THE Help_Knock_Detector SHALL report the Help_Knock_Rule as met.
2. WHEN a gap between consecutive Knock_Events is 600 ms or more, THE Help_Knock_Detector SHALL restart the count at 1 with the later Knock_Event.
3. WHEN the Help_Knock_Detector reports the Help_Knock_Rule as met, THE Signal_Router SHALL raise the Help_Alarm on every Screen, except on the Spell_Screen while Tap_Spelling is on (see Requirement 13).
4. WHEN the Help_Alarm is raised from Knock_Events, THE Help_Alarm SHALL use the same audible and visual alarm, with at most 3 flashes per second, as for a switch.
5. THE Help_Knock_Detector SHALL be a pure function of the Knock_Events and their timestamps, with no timers and no `Date.now()`.
6. WHEN the user answers Yes or No with 1 or 2 knocks, THE Signal_Router SHALL leave the Help_Alarm off.
7. WHILE the Spell_Screen is active and Tap_Spelling is off, THE Signal_Router SHALL keep applying the Help_Knock_Rule to Knock_Events as on every other Screen.

### Requirement 12: Core property tests

**User Story:** As a developer, I want property tests of the knock logic, so that detection rules hold for any input.

#### Acceptance Criteria

1. THE Knock_Detector tests SHALL include a fast-check property that one knock followed by decaying ringing yields exactly one Knock_Event.
2. THE Knock_Detector tests SHALL include a fast-check property that n knocks spaced at least 250 ms apart yield n Knock_Events.
3. THE Knock_Detector tests SHALL include a fast-check property that steady noise below the Onset_Threshold yields no Knock_Event.
4. THE Knock_Detector tests SHALL include a fast-check property that the same input yields the same output.
5. THE Help_Knock_Detector tests SHALL include a fast-check property that fewer than 8 knocks, or any gap of 600 ms or more within a run, never reports the Help_Knock_Rule as met.
6. THE Knock_Detector and Help_Knock_Detector tests SHALL pass the clock time as an argument and use no real timers.

### Requirement 13: Tap-code spelling (optional)

**User Story:** As a speaker who knocks in tap code, I want to spell messages on a 5×5 grid, so that I can write full sentences with only knocks.

#### Acceptance Criteria

1. WHERE Tap_Spelling is enabled in the Settings_Panel, THE Spell_Screen SHALL send Knock_Events to the TapDecoder, with row knocks, a pause, then column knocks forming one letter.
2. WHERE Tap_Spelling is enabled, THE Spell_Screen SHALL publish the characters and commands that the TapDecoder returns on the Spell_Bus.
3. WHERE Tap_Spelling is enabled, THE Spell_Screen SHALL show the Tap_Grid with row numbers 1 to 5 and column numbers 1 to 5 as text.
4. WHEN the TapDecoder has received the row knocks of a letter, THE Spell_Screen SHALL highlight that row of the Tap_Grid with an outline and a text marker in addition to colour.
5. WHEN the TapDecoder has received the column knocks of a letter, THE Spell_Screen SHALL highlight that column of the Tap_Grid in the same way.
6. WHEN the TapDecoder returns a character, THE Spell_Screen SHALL append the character to the Composer buffer and update the Suggestion_List.
7. WHILE the Spell_Screen is active and Tap_Spelling is enabled, THE Signal_Router SHALL deliver the TapDecoder `tick` with the clock time.
8. WHERE Tap_Spelling is enabled, THE Storage_Adapter SHALL persist the Tap_Spelling setting.
9. WHILE the Spell_Screen is active and Tap_Spelling is enabled, THE Signal_Router SHALL NOT apply the Help_Knock_Rule to Knock_Events, because a row group and a column group separated by a short pause (for example T = 4+4, Y = 5+4, Z = 5+5, SPEAK = 6+3) add up to 8 or more knocks with gaps under 600 ms.
10. WHILE the Spell_Screen is active and Tap_Spelling is enabled, WHEN the TapDecoder returns the HELP command (8 or more knocks in one group), THE Signal_Router SHALL raise the Help_Alarm through the same `openHelp` action as the Help_Knock_Rule.
11. WHILE the Spell_Screen is active and Tap_Spelling is enabled, THE Signal_Router SHALL NOT publish the HELP command on the Spell_Bus as a spelled character or command.
12. WHEN the active Screen is not the Spell_Screen, or the Spell_Screen is active with Tap_Spelling off, THE Signal_Router SHALL keep using the Help_Knock_Rule of Requirement 11 unchanged.
