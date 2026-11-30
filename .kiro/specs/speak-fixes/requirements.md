# Requirements Document

## Introduction

`speak-fixes` is a set of four fixes to the `speak-app` Spirit Telegraph App. It reuses the existing `signal-core` types (`MorseDecoder`, `AdaptiveTiming`, `Composer`, the command table) and the `speak-app` Store, Settings_Panel and Speech_Adapter. It does not redefine them.

1. **Typing speed and calibration (R1).** The user sets the dot length directly, picks a preset, or calibrates by pressing the Telegraph_Key five times.
2. **Kept suggestions (R2).** After the Composer inserts an automatic space, the suggestions for the finished word stay available so that ACCEPT_SUGGESTION can still correct that word.
3. **Voice notice hook (R3).** One shared hook supplies the voice list and re-renders when the browser loads voices, so that the Voice_Notice is correct on every Screen.
4. **Favicon (R4).** The App ships an SVG candle favicon that resolves under the GitHub Pages base path.

Every new control is operable with a single switch and has English and Romanian text. The photosensitive, contrast, target-size and no-time-pressure rules of `accessibility.md` apply to all new UI.

## Glossary

- **App**: The Spirit Telegraph single-page web application.
- **Store**: The Zustand store that holds settings, phrases, draft and message history.
- **Storage_Adapter**: The adapter that reads and writes `localStorage` inside try/catch.
- **Settings_Panel**: The panel holding all user-configurable options.
- **Spell_Screen**: The Screen on which the user spells messages in Morse code.
- **Yes_No_Screen**: The Screen that shows the question, the answer and the answer history.
- **Phrase_Board**: The Screen listing the quick phrases.
- **Telegraph_Key**: The large on-screen button that produces `down` and `up` events while pressed with a pointer, a touch, Space or Enter.
- **Morse_Decoder**: The `signal-core` `MorseDecoder` class that turns press and gap timings into characters and commands.
- **Dot_Length**: The length of one Morse unit, in whole milliseconds. A dot lasts 1 unit, a dash 3 units, a gap inside a letter 1 unit, a gap between letters 3 units and a gap between words 7 units.
- **Typing_Speed**: The Store setting `typingSpeedMs`, which is the Dot_Length the Morse_Decoder starts from. It is passed to the Morse_Decoder as `initialUnitMs`.
- **Speed_Range**: The closed interval from 60 ms to 600 ms.
- **Speed_Presets**: Four named values: Fast (100 ms), Normal (150 ms), Slow (250 ms) and Very slow (400 ms).
- **Speed_Control**: The Settings_Panel control that shows and edits the Typing_Speed.
- **Calibration**: A guided mode in which the user presses the Telegraph_Key 5 times so that the App measures the Dot_Length.
- **Calibrate_Button**: The button that starts a Calibration. One is in the Settings_Panel and one is on the Spell_Screen.
- **Calibration_Press**: One press of the Telegraph_Key, from `down` to `up`, counted during a Calibration. Any press duration counts.
- **Calibration_Result**: The median of the 5 Calibration_Press durations, clamped to the Speed_Range and rounded to whole milliseconds.
- **Calibration_Announcer**: The `aria-live="polite"` region that announces Calibration progress and the Calibration_Result.
- **Composer**: The `signal-core` `Composer` class that holds the message buffer.
- **Auto_Space**: The space the Spell_Screen inserts after the Morse_Decoder reports a word gap.
- **Finished_Word**: The last word that precedes an Auto_Space.
- **Suggestion_Engine**: The pure module in `src/core/prediction` that returns word suggestions for a prefix.
- **Suggestion_List**: The list of suggestions shown on the Spell_Screen, with one selected suggestion.
- **Kept_Suggestions**: The Suggestion_List computed for the Finished_Word and retained after an Auto_Space.
- **Decoded_Symbol**: Any token from the Morse_Decoder: a letter, a digit, a punctuation character or a command.
- **Speech_Adapter**: The adapter in `src/output` that wraps `speechSynthesis`.
- **Voice_Notice**: The on-screen message shown when no voice exists for the selected language.
- **Voices_Hook**: The single React hook `useVoices` in `src/app` that returns the voices matching the selected language and the Voice_Notice state.
- **Fake_Speech_Adapter**: A test double of the Speech_Adapter whose voice list and `voiceschanged` event the test controls.
- **Favicon**: The SVG file `public/favicon.svg` that shows a candle.
- **Seance_Palette**: The Seance theme colours defined in `src/ui/theme/tokens.css`: `--color-bg`, `--color-panel`, `--color-text`, `--color-accent`, `--color-candle`.
- **Base_Path**: The Vite `base` value, `/spirit-telegraph/` in production.
- **Locale_Files**: `src/i18n/en.json` and `src/i18n/ro.json`.

## Requirements

### Requirement 1: Typing speed and calibration

**User Story:** As a speaker with slow or fast presses, I want to set my dot length by number, preset or calibration, so that the App decodes my Morse correctly from the first letter.

#### Acceptance Criteria

1. THE Store SHALL hold the Typing_Speed as a whole number of milliseconds with a default of 150.
2. THE Speed_Control SHALL accept Typing_Speed values from 60 ms to 600 ms.
3. IF a Typing_Speed value outside the Speed_Range or a non-integer value is stored or entered, THEN THE Store SHALL replace the value with the nearest whole number inside the Speed_Range.
4. THE Settings_Panel SHALL show four Speed_Presets: Fast at 100 ms, Normal at 150 ms, Slow at 250 ms and Very slow at 400 ms.
5. WHEN the user activates a Speed_Preset, THE Store SHALL set the Typing_Speed to the value of that Speed_Preset.
6. THE Speed_Control SHALL show the current Typing_Speed in milliseconds and indicate the Speed_Preset whose value equals the Typing_Speed, using text in addition to colour.
7. WHEN the Typing_Speed changes, THE Storage_Adapter SHALL persist the new value to `localStorage`.
8. WHEN the App starts, THE Store SHALL load the persisted Typing_Speed through the Storage_Adapter.
9. IF the persisted Typing_Speed is missing or is not a number, THEN THE Store SHALL use the default of 150 ms.
10. THE Spell_Screen SHALL create the Morse_Decoder with `initialUnitMs` equal to the Typing_Speed.
11. WHEN the Typing_Speed changes, THE Spell_Screen SHALL replace the Morse_Decoder with a new Morse_Decoder created with `initialUnitMs` equal to the new Typing_Speed.
12. WHEN the Spell_Screen replaces the Morse_Decoder, THE Spell_Screen SHALL keep the Composer buffer unchanged.
13. THE Settings_Panel SHALL contain a Calibrate_Button.
14. THE Spell_Screen SHALL contain a Calibrate_Button.
15. WHEN the user activates a Calibrate_Button, THE App SHALL start a Calibration and show the instruction text "Press the key 5 times at the speed you want to use" together with a count of Calibration_Presses received out of 5.
16. WHILE a Calibration is running, THE App SHALL count every press of the Telegraph_Key as a Calibration_Press regardless of its duration and SHALL NOT pass that press to the Morse_Decoder, the Long_Hold_Detector or the Composer.
17. WHEN a Calibration_Press ends, THE Calibration_Announcer SHALL announce the number of Calibration_Presses received out of 5.
18. WHEN the 5th Calibration_Press ends, THE App SHALL compute the Calibration_Result as the median of the 5 durations, clamped to the Speed_Range.
19. WHEN the App computes the Calibration_Result, THE Store SHALL set the Typing_Speed to the Calibration_Result.
20. WHEN the App computes the Calibration_Result, THE Calibration_Announcer SHALL announce "Your dot is N ms", where N is the Calibration_Result.
21. WHEN the user presses Escape while a Calibration is running, THE App SHALL end the Calibration and leave the Typing_Speed unchanged.
22. WHILE a Calibration is running, THE App SHALL provide a Cancel button of at least 96 px height that ends the Calibration and leaves the Typing_Speed unchanged.
23. WHILE a Calibration is running, THE App SHALL wait for the user without a time limit.
24. WHEN a Calibration ends by completion or cancellation, THE App SHALL return keyboard focus to the Calibrate_Button that started the Calibration.
25. THE Calibration_Result computation SHALL be a pure function in `src/core` that takes an array of press durations in milliseconds and returns a whole number in the Speed_Range.
26. THE test suite SHALL verify that the Morse_Decoder decodes "HELLO WORLD" from an exact 1:3:7 timeline at Dot_Lengths of 80, 120, 180, 250 and 400 ms when the Typing_Speed equals that Dot_Length.
27. THE test suite SHALL verify with fast-check that the Morse_Decoder decodes "HELLO WORLD" at any Typing_Speed in the Speed_Range when each press and gap duration deviates from the exact 1:3:7 timeline by at most 10 percent.
28. THE test suite SHALL verify with fast-check that the Calibration_Result equals the median of the 5 durations clamped to the Speed_Range, for any 5 durations.

### Requirement 2: Kept suggestions after an automatic space

**User Story:** As a speaker who finishes a word and pauses, I want the suggestions for that word to stay available after the space is inserted, so that I can still accept a better word with one command.

#### Acceptance Criteria

1. WHEN the Spell_Screen inserts an Auto_Space, THE Spell_Screen SHALL keep the Suggestion_List computed for the Finished_Word as the Kept_Suggestions.
2. WHILE Kept_Suggestions exist, THE Spell_Screen SHALL show the Kept_Suggestions in the Suggestion_List with the same selected suggestion as before the Auto_Space.
3. WHEN the user issues ACCEPT_SUGGESTION while Kept_Suggestions exist, THE Composer SHALL replace the Finished_Word with the selected suggestion and leave exactly one space after it.
4. WHEN the user issues ACCEPT_SUGGESTION while Kept_Suggestions exist, THE Spell_Screen SHALL record the selected suggestion in the Personal_Vocabulary.
5. WHEN the user issues NEXT_SUGGESTION while Kept_Suggestions exist, THE Spell_Screen SHALL move the selection to the next Kept_Suggestion and wrap to the first after the last.
6. WHEN the Morse_Decoder reports any Decoded_Symbol other than ACCEPT_SUGGESTION or NEXT_SUGGESTION while Kept_Suggestions exist, THE Spell_Screen SHALL clear the Kept_Suggestions.
7. WHILE Kept_Suggestions exist, THE Spell_Screen SHALL retain the Kept_Suggestions without a time limit until the next Decoded_Symbol.
8. IF the user issues ACCEPT_SUGGESTION and no Kept_Suggestions and no current suggestions exist, THEN THE Composer SHALL leave the draft unchanged.
9. WHEN the Kept_Suggestions change from present to cleared or from cleared to present, THE Spell_Screen SHALL announce the change through an `aria-live="polite"` region using text from the Locale_Files.
10. THE test suite SHALL verify that after "HI" followed by an Auto_Space and ACCEPT_SUGGESTION, the draft holds the selected suggestion followed by exactly one space.
11. THE test suite SHALL verify that NEXT_SUGGESTION after an Auto_Space moves the selection, and that any other Decoded_Symbol clears the Kept_Suggestions.

### Requirement 3: Shared voice notice hook

**User Story:** As a caregiver, I want the "no voice for this language" notice to be correct on every Screen as soon as the browser has loaded its voices, so that I know whether speech will work.

#### Acceptance Criteria

1. THE App SHALL provide one Voices_Hook that returns the list of voices matching the selected language and a Boolean that states whether the Voice_Notice is needed.
2. WHEN the browser fires `voiceschanged`, THE Voices_Hook SHALL re-read the voice list from the Speech_Adapter and cause the consuming component to re-render.
3. WHEN the consuming component unmounts, THE Voices_Hook SHALL remove its `voiceschanged` listener.
4. THE Spell_Screen, THE Yes_No_Screen and THE Phrase_Board SHALL each obtain their voice list and Voice_Notice state from the Voices_Hook.
5. WHILE the Voices_Hook reports that no voice matches the selected language, THE Spell_Screen, THE Yes_No_Screen and THE Phrase_Board SHALL each show the Voice_Notice with text from the Locale_Files.
6. WHEN the Voices_Hook reports that a matching voice exists after previously reporting none, THE Spell_Screen, THE Yes_No_Screen and THE Phrase_Board SHALL remove the Voice_Notice.
7. THE Voice_Notice SHALL have the `role="status"` attribute and SHALL pair its colour with text.
8. WHEN the selected language changes, THE Voices_Hook SHALL recompute the matching voices for the new language.
9. THE Settings_Panel SHALL continue to show the voice list for the selected language and MAY use the Voices_Hook in place of its own `voiceschanged` listener.
10. THE test suite SHALL verify the Voices_Hook with a Fake_Speech_Adapter: initial empty list shows the notice, a `voiceschanged` event that adds a matching voice removes the notice, and unmount removes the listener.
11. THE test suite SHALL verify that each of the Spell_Screen, the Yes_No_Screen and the Phrase_Board shows the Voice_Notice when the Fake_Speech_Adapter has no matching voice and removes the Voice_Notice after `voiceschanged` adds one.

### Requirement 4: Favicon

**User Story:** As a caregiver with several browser tabs open, I want a candle icon on the Spirit Telegraph tab, so that I can find the App quickly.

#### Acceptance Criteria

1. THE App SHALL include the Favicon at `public/favicon.svg`.
2. THE Favicon SHALL draw a candle with a flame, using only colours from the Seance_Palette.
3. THE Favicon SHALL be a self-contained SVG file with a `viewBox`, without script elements, external references or embedded raster images.
4. THE Favicon SHALL remain recognisable as a candle on a 16 px by 16 px tab icon, with a flame shape distinct from the candle body.
5. THE `index.html` file SHALL contain a `link` element with `rel="icon"` and `type="image/svg+xml"` that points to the Favicon through the Vite Base_Path.
6. WHEN the App is built with the Base_Path `/spirit-telegraph/`, THE built `index.html` SHALL reference the Favicon at `/spirit-telegraph/favicon.svg`.
7. WHEN the App is served from the Base_Path, THE static server SHALL return the Favicon with HTTP status 200.
8. THE App SHALL NOT request any favicon from a third-party host.
9. THE Favicon SHALL contain no flashing or animation.

### Requirement 5: Accessibility

**User Story:** As a speaker who uses a single switch, I want every new control to work with that switch and to be readable, so that the fixes do not add barriers.

#### Acceptance Criteria

1. THE Speed_Control, THE Speed_Presets, THE Calibrate_Button and THE Cancel button SHALL be operable with the keyboard and with a single switch (Space or Enter).
2. THE Speed_Control, THE Speed_Presets, THE Calibrate_Button and THE Cancel button SHALL each have an accessible name from the Locale_Files and a touch target of at least 48 px by 48 px.
3. THE Calibrate_Button on the Spell_Screen and the Cancel button SHALL be at least 96 px tall.
4. THE Speed_Control, THE Speed_Presets, THE Calibrate_Button and THE Cancel button SHALL show a focus indicator of at least 3 px with a contrast ratio of at least 3:1 against adjacent colours.
5. THE Speed_Control SHALL expose a visible text label and its unit "ms" to assistive technology.
6. WHILE a Calibration is running, THE App SHALL show the Calibration progress as text and as a count, without relying on colour alone.
7. THE Calibration view SHALL contain no element that flashes more than 3 times per second and SHALL show no animation when `prefers-reduced-motion: reduce` is set.
8. THE Calibration view SHALL remain fully readable with the in-app Large text setting and at 200 percent browser zoom.
9. THE Spell_Screen, THE Settings_Panel and THE Calibration view SHALL pass an axe check with no violations in the Playwright tests.
10. THE Spell_Screen SHALL keep the Calibrate_Button reachable by keyboard Tab order after the Telegraph_Key and before the Suggestion_List.

### Requirement 6: English and Romanian text

**User Story:** As a Romanian-speaking caregiver, I want every new message in Romanian, so that the App is bilingual in the new features too.

#### Acceptance Criteria

1. THE App SHALL read every new user-facing string from the Locale_Files.
2. THE Locale_Files SHALL contain, for each new key, an English value in `en.json` and a Romanian value in `ro.json`.
3. THE Locale_Files SHALL contain strings for the Speed_Control label, the four Speed_Presets, the Calibrate_Button, the Calibration instruction, the Calibration progress, the Cancel button, the "Your dot is N ms" announcement and the Kept_Suggestions announcement.
4. WHEN the selected language is Romanian, THE Calibration_Announcer SHALL announce the Calibration_Result with the Romanian text and the value N in milliseconds.
5. THE test suite SHALL verify that the key set of `en.json` equals the key set of `ro.json`.
6. THE Romanian strings SHALL use the diacritics ă, â, î, ș and ț where Romanian orthography requires them.
