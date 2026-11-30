# Requirements Document

## Introduction

`speak-app` turns the `signal-core` library (`src/core`) into the first complete, deployed Spirit Telegraph app. A person with one reliable movement uses a single switch (Space or Enter, or a press on an on-screen telegraph key) to spell messages in Morse code, answer Yes/No questions, call for help and speak phrases. A caregiver reads the large output and switches screens with tabs.

This spec covers the app shell, themes, fonts, the Spell, Yes/No and Phrases screens, Settings, speech output, the Help alarm, word suggestions, persistence and deployment. Blink input, knock input, tap-code input, the trainer and PWA/offline support are out of scope and belong to later specs. Existing `signal-core` types and classes (`SignalEvent`, `MorseDecoder`, `YesNoDecoder`, `Composer`, the command table) are reused and not redefined.

Acceptance for the whole spec: using only the Space key, a first-time user can spell and speak "HELLO", answer a Yes/No question, trigger and dismiss Help, and speak a phrase. These flows are verified keyboard-only in a real browser with the Playwright MCP server.

## Glossary

- **App**: The Spirit Telegraph single-page web application.
- **Switch_Input**: The adapter in `src/sensors` that converts Space, Enter, J, K key events and pointer/touch events on the Telegraph_Key into `SignalEvent` values.
- **Telegraph_Key**: The large on-screen button that produces `down` and `up` events while pressed with a pointer, a touch, Space or Enter. Each of the Spell Screen, the Yes_No_Screen and the Phrase_Board has one.
- **Clock**: The single time source of the App: `performance.now()` for tick times and `event.timeStamp` for event times, both rounded to whole milliseconds.
- **Hold_Threshold**: The press duration that opens the Help_Alarm on the current Screen. On the Spell Screen it is the larger of the Long_Hold_Time and the current `longHoldMs` of the `MorseDecoder`. On the other Screens it is the Long_Hold_Time.
- **Dev_Dependencies**: The test packages `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `@playwright/test` and `@axe-core/playwright`.
- **Font_Packages**: The npm packages `@fontsource/atkinson-hyperlegible` and `@fontsource/special-elite`.
- **Signal_Router**: The component in `src/app` that sends each `SignalEvent` to exactly one consumer according to the active screen: `MorseDecoder` (Spell), `YesNoDecoder` (Yes/No) or Scanner (Phrases). It also feeds the Long_Hold_Detector on every screen.
- **Long_Hold_Detector**: The component that reports a long hold when a switch press lasts at least the Long_Hold_Time.
- **Long_Hold_Time**: The press duration that raises the Help_Alarm. Default 3000 ms, configurable in Settings between 1500 ms and 10000 ms.
- **Screen**: One of Spell, Yes/No or Phrases.
- **Tab_Bar**: The set of tabs the caregiver uses to switch Screens.
- **Settings_Panel**: The panel holding all user-configurable options.
- **Theme**: Either Seance (dark) or Daylight (light, high contrast), defined by CSS custom properties in `src/ui/theme/tokens.css`.
- **Ticker_Tape**: The paper-strip display that prints each dot and dash as it is decoded from a press.
- **Candle**: The flame graphic that brightens once per signal.
- **Message_Display**: The huge-type area that shows the Composer buffer.
- **Caregiver_View**: The mode in which only the Message_Display is shown, filling the screen.
- **Letter_Announcer**: The `aria-live="polite"` region that announces the last decoded letter.
- **Cheat_Sheet**: The reference list of the 48 Morse alphabet entries and the seven commands.
- **Composer**: The `signal-core` `Composer` class that holds the message buffer.
- **Speech_Adapter**: The adapter in `src/output` that wraps `speechSynthesis`.
- **Voice_Notice**: The on-screen message shown when no voice exists for the selected language.
- **Yes_No_Screen**: The Screen that shows the question, the answer and the answer history.
- **Answer_History**: The list of the last 5 answers on the Yes_No_Screen, each with its question, answer and time.
- **Help_Alarm**: The full-screen "spirit bell" overlay with sound, vibration and HELP NEEDED text.
- **Bell_Sound**: The bell tone generated with Web Audio.
- **Phrase_Board**: The Screen listing 9 phrases.
- **Phrase**: A text with one English and one Romanian version.
- **Scanner**: The component that moves a highlight across the Phrase_Board items at a fixed interval.
- **Scan_Interval**: The seconds between highlight moves, configurable from 0.5 to 10 seconds, default 2 seconds.
- **Suggestion_Engine**: The pure module in `src/core/prediction` that returns word suggestions for a prefix.
- **Word_List**: A bundled file of the 3,000 most common words of one language, built from hermitdave/FrequencyWords.
- **Personal_Vocabulary**: The words the user has completed before, with a use count for each.
- **Folded_Form**: A word lowercased with Romanian diacritics (ă, â, î, ș, ț and the cedilla forms ş, ţ) replaced by their ASCII base letters (a, a, i, s, t).
- **Store**: The Zustand store that holds settings, phrases, draft and message history.
- **Storage_Adapter**: The adapter that reads and writes `localStorage` inside try/catch.
- **Message_History**: The list of the last 50 spoken messages.
- **CI_Workflow**: The GitHub Actions workflow in `.github/workflows` that checks and deploys the App.

## Requirements

### Requirement 1: Themes and fonts

**User Story:** As a caregiver, I want a dark parlor theme and a high-contrast light theme, so that the App is readable in a dim bedroom and in a bright ward.

#### Acceptance Criteria

1. THE App SHALL provide the Seance Theme and the Daylight Theme, each defined only by CSS custom properties in `src/ui/theme/tokens.css` with the color values listed in `design.md`.
2. THE App SHALL start in the Seance Theme until the user selects a Theme in the Settings_Panel.
3. WHEN the user selects a Theme in the Settings_Panel, THE App SHALL apply the Theme to all Screens within 100 ms and persist the choice.
4. THE App SHALL render the Message_Display and the Yes/No answers with a text-to-background contrast ratio of at least 7:1 in both Themes.
5. THE App SHALL use Atkinson Hyperlegible for UI text and Special Elite for message text, loaded from the Font_Packages and bundled by Vite, with no request to any other origin.
6. THE App SHALL include the license text of each font in the built output, taken from the license file of its Font_Package.
7. WHERE the Settings_Panel option "Large text" is on, THE App SHALL increase UI text size by at least 25%.
8. WHILE the operating system reports `prefers-contrast: more`, THE App SHALL use the Daylight Theme tokens unless the user has selected a Theme.

### Requirement 2: App shell, tabs and settings access

**User Story:** As a caregiver, I want tabs for the three Screens and a Settings panel, so that I can move around the App with a keyboard or a pointer.

#### Acceptance Criteria

1. THE App SHALL show a Tab_Bar with three tabs named Spell, Yes/No and Phrases, and a button that opens the Settings_Panel.
2. WHEN the user activates a tab with a pointer, Enter or Space while the tab has focus, THE App SHALL show the matching Screen.
3. WHEN the Left or Right arrow key is pressed while a tab has focus, THE Tab_Bar SHALL move focus to the previous or next tab.
4. WHEN the user opens the Settings_Panel, THE App SHALL move focus into the panel and return focus to the opening button when the panel closes.
5. WHILE the Settings_Panel is open, THE Signal_Router SHALL send no switch event to a decoder or the Scanner, except for the Long_Hold_Detector.
6. THE App SHALL take all user-facing text from `src/i18n/en.json` and `src/i18n/ro.json`.
7. WHEN the user selects a UI language in the Settings_Panel, THE App SHALL show all UI text in that language.
8. THE App SHALL give every interactive element an accessible name, a focus indicator at least 3 px wide, and a target size of at least 48×48 px.

### Requirement 3: Switch input

**User Story:** As a speaker, I want to press Space, Enter or a large on-screen key, so that one movement produces signals.

#### Acceptance Criteria

1. WHEN a Space or Enter `keydown` event arrives with `repeat` equal to false, THE Switch_Input SHALL emit a `down` `SignalEvent` with source `switch`, channel 0 and the event time in milliseconds.
2. WHEN a Space or Enter `keyup` event arrives for a key that produced a `down` event, THE Switch_Input SHALL emit an `up` `SignalEvent` with source `switch` and channel 0.
3. IF a `keydown` event arrives with `repeat` equal to true, THEN THE Switch_Input SHALL emit no `SignalEvent`.
4. WHEN a pointer or touch press begins on the Telegraph_Key, THE Switch_Input SHALL emit a `down` `SignalEvent` with source `switch` and channel 0.
5. WHEN the pointer or touch press on the Telegraph_Key ends or is cancelled, THE Switch_Input SHALL emit an `up` `SignalEvent`.
6. WHEN a Space or Enter key event targets a button, a tab or a text field, THE Switch_Input SHALL leave the event to the focused element and emit no `SignalEvent`, unless the focused element is the Telegraph_Key.
7. WHERE the Settings_Panel option "Two-switch mode" is on, THE Switch_Input SHALL emit a `pulse` `SignalEvent` on channel 0 for each J `keydown` with `repeat` false and a `pulse` on channel 1 for each K `keydown` with `repeat` false.
8. WHERE "Two-switch mode" is on, THE App SHALL configure the `MorseDecoder` with `mode` set to `two-switch`.
9. WHEN the browser window loses focus while a switch is held, THE Switch_Input SHALL emit an `up` `SignalEvent`.
10. THE Switch_Input SHALL read time only from the Clock, using `event.timeStamp` rounded to whole milliseconds, and pass it as milliseconds to `src/core`.
11. WHEN a Space or Enter `keydown` or `keyup` event targets the Telegraph_Key, THE Switch_Input SHALL prevent the default activation, so that the Telegraph_Key button receives no click from the event.

### Requirement 4: Signal routing

**User Story:** As a speaker, I want the same switch to do the right thing on each Screen, so that I never need a second control.

#### Acceptance Criteria

1. WHILE the Spell Screen is active, THE Signal_Router SHALL feed each `SignalEvent` to the `MorseDecoder` and send each emitted token to the Composer.
2. WHILE the Yes_No_Screen is active, THE Signal_Router SHALL feed each `SignalEvent` to the `YesNoDecoder`.
3. WHILE the Phrase_Board is active, THE Signal_Router SHALL feed each `SignalEvent` to the Scanner and no `SignalEvent` to the `MorseDecoder`.
4. WHEN a timer tick fires, THE Signal_Router SHALL call `tick` on the active decoder with the current Clock time in whole milliseconds at least every 50 ms, so that event times and tick times share one time base.
5. WHEN the user switches Screen, THE Signal_Router SHALL discard any partial symbol, pending count or scan state of the previous Screen.
6. WHILE any Screen is active, THE Long_Hold_Detector SHALL receive every `SignalEvent`.
7. WHEN a Screen becomes active, THE App SHALL move focus to the Telegraph_Key of that Screen, so that Space and Enter presses of the speaker become `SignalEvent` values and do not activate a tab or type into a field.

### Requirement 5: Spell screen feedback

**User Story:** As a speaker and a caregiver, I want to see and hear every signal, so that I know what the App understood.

#### Acceptance Criteria

1. WHEN a press ends and the `MorseDecoder` classifies it, THE Ticker_Tape SHALL print a dot or a dash for the press.
2. WHEN the `MorseDecoder` emits a `char`, `space` or `command` token, THE Ticker_Tape SHALL print a separator mark for the symbol end.
3. WHEN a `down` `SignalEvent` arrives, THE Candle SHALL brighten and then return to its steady state within 600 ms, using a change in brightness and no flashing.
4. THE App SHALL change the Candle no more than 3 times in any one-second period.
5. WHILE the operating system reports `prefers-reduced-motion: reduce`, THE App SHALL show the Candle brightness change and the Ticker_Tape without scrolling or flicker animation.
6. WHEN the Composer buffer changes, THE Message_Display SHALL show the new buffer in Special Elite at a size of at least 48 px.
7. WHEN the `MorseDecoder` emits a `char` token, THE Letter_Announcer SHALL announce that letter.
8. WHERE the Settings_Panel option "Sounder click" is on, THE App SHALL play a click generated with Web Audio for each `down` and each `up` `SignalEvent`.
9. WHERE the Settings_Panel option "Vibration" is on and the browser supports `navigator.vibrate`, THE App SHALL vibrate for 30 ms on each `down` `SignalEvent`.
10. THE App SHALL show a Telegraph_Key at least 96 px tall on the Spell Screen, the Yes_No_Screen and the Phrase_Board.
11. IF the `MorseDecoder` emits an `unknown` token, THEN THE App SHALL show a hint in plain text that the symbol was not recognised and that the Cheat_Sheet lists the valid symbols.
12. WHEN the `MorseDecoder` emits a valid token after an `unknown` token, THE App SHALL remove the hint.

### Requirement 6: Spell screen commands, cheat sheet and caregiver view

**User Story:** As a speaker, I want to speak, undo and clear my message with commands, so that I stay in control of what is said.

#### Acceptance Criteria

1. THE Cheat_Sheet SHALL list the 48 Morse alphabet entries and the seven commands SPACE, BACKSPACE, SPEAK, CLEAR, ACCEPT_SUGGESTION, NEXT_SUGGESTION and HELP, each with its dot-dash pattern.
2. THE App SHALL provide the Cheat_Sheet through a control on the Spell Screen that opens and closes it with Enter, Space or a pointer.
3. WHEN the Composer returns a `speak-requested` event with non-empty text, THE App SHALL speak the text through the Speech_Adapter and add it to the Message_History.
4. IF the Composer returns a `speak-requested` event with empty text, THEN THE App SHALL speak nothing and show the plain text "Nothing to say yet".
5. WHEN the Composer returns a `clear-requested` event, THE App SHALL open a confirmation dialog showing the text to be cleared, with the buttons "Clear" and "Keep".
6. WHEN the user chooses "Clear", THE App SHALL call `confirmClear` on the Composer.
7. WHEN the user chooses "Keep" or presses Escape, THE App SHALL close the dialog and leave the Composer buffer unchanged.
8. WHILE the confirmation dialog is open, THE App SHALL give initial focus to the "Keep" button.
9. WHEN the user activates the Caregiver_View toggle, THE App SHALL show only the Message_Display at full-screen size and a control that closes the Caregiver_View.
10. WHILE the Caregiver_View is on, THE App SHALL keep the Letter_Announcer, the Help_Alarm and the switch input active.
11. WHEN the Composer returns a `help-requested` event, THE App SHALL open the Help_Alarm.

### Requirement 7: Speech output

**User Story:** As a speaker, I want my messages spoken in my language and voice, so that the people around me hear me.

#### Acceptance Criteria

1. THE Speech_Adapter SHALL speak text through `speechSynthesis` using the voice, language, rate and pitch chosen in the Settings_Panel.
2. THE Settings_Panel SHALL offer a speech language of English (`en`) or Romanian (`ro-RO`), a voice list filtered by the chosen language, and a rate from 0.5 to 2.0.
3. WHEN the user changes the speech language, THE App SHALL select the first available voice for that language by BCP-47 prefix.
4. IF no voice exists for the chosen language, THEN THE App SHALL show the Voice_Notice on the Spell Screen, the Yes_No_Screen, the Phrase_Board and the Settings_Panel, and speak with the browser default voice.
5. IF `speechSynthesis` is not available, THEN THE App SHALL show a plain-text notice that speech is not available in this browser and continue to show all text output.
6. WHEN the user activates a "Test voice" button in the Settings_Panel, THE Speech_Adapter SHALL speak a sample sentence in the chosen language.
7. WHEN the Speech_Adapter starts a new utterance, THE Speech_Adapter SHALL cancel any utterance still being spoken.
8. THE App SHALL start speech only on a SPEAK command, a Yes/No answer, a Phrase selection, the "Test voice" button or a Help_Alarm.

### Requirement 8: Yes/No screen

**User Story:** As a caregiver, I want to ask a question and see and hear a clear answer, so that the speaker can answer with one or two signals.

#### Acceptance Criteria

1. THE Yes_No_Screen SHALL provide a text field in which the caregiver types an optional question and a Telegraph_Key.
2. THE Signal_Router SHALL feed switch `SignalEvent` values to a `YesNoDecoder` configured with the source `switch` and the settle window set in the Settings_Panel, between 500 ms and 10000 ms, default 1500 ms.
3. WHEN the `YesNoDecoder` emits an `answer` token with value `yes`, THE Yes_No_Screen SHALL show the word YES with a check mark in ectoplasm green, and the Speech_Adapter SHALL speak "Yes" when the speech language is English and "Da" when the speech language is Romanian.
4. WHEN the `YesNoDecoder` emits an `answer` token with value `no`, THE Yes_No_Screen SHALL show the word NO with a cross mark in blood orange, and the Speech_Adapter SHALL speak "No" when the speech language is English and "Nu" when the speech language is Romanian.
5. WHEN an answer is shown, THE Yes_No_Screen SHALL announce the answer in an `aria-live="polite"` region.
6. WHEN an answer is shown, THE Yes_No_Screen SHALL add the question text, the answer and the time to the Answer_History, keeping the last 5 entries.
7. WHILE the caregiver is typing in the question field, THE Signal_Router SHALL send no Space or Enter key event to the `YesNoDecoder`.
8. WHEN the user activates a "New question" button, THE Yes_No_Screen SHALL clear the shown answer and the question field and move focus to the question field.
9. THE Yes_No_Screen SHALL show a hint that one signal means YES and two signals mean NO.
10. WHEN the caregiver presses Enter in the question field, THE Yes_No_Screen SHALL move focus to the Telegraph_Key and THE Signal_Router SHALL send that Enter key press to no decoder.

### Requirement 9: Help alarm

**User Story:** As a speaker, I want a reliable way to call for help from any screen, so that a caregiver comes quickly.

#### Acceptance Criteria

1. WHEN a switch press lasts at least the Hold_Threshold of the active Screen, THE Help_Alarm SHALL open.
2. WHEN the `MorseDecoder` emits a `command` token named HELP on the Spell Screen, THE Help_Alarm SHALL open.
3. WHILE the Help_Alarm is open, THE Help_Alarm SHALL cover the whole viewport and show the text HELP NEEDED at a size of at least 96 px.
4. WHILE the Help_Alarm is open, THE Help_Alarm SHALL pulse its border no more than 2 times per second, using a pattern that also shows a text label, so that meaning is not conveyed by color alone.
5. WHILE the Help_Alarm is open, THE Help_Alarm SHALL repeat the Bell_Sound at an interval of no more than 3 seconds, at a volume set by the Settings_Panel option "Alarm volume".
6. WHERE the browser supports `navigator.vibrate`, THE Help_Alarm SHALL vibrate with a repeating pattern while open.
7. WHEN the Help_Alarm opens, THE Help_Alarm SHALL announce "Help needed" in an `aria-live="assertive"` region.
8. WHEN the Help_Alarm opens, THE Speech_Adapter SHALL speak "Help needed" once.
9. WHEN a switch press that began after the Help_Alarm opened lasts at least 2000 ms, THE Help_Alarm SHALL close.
10. WHEN the user activates the "I'm here" button, THE Help_Alarm SHALL close.
11. WHILE the Help_Alarm is open, THE Help_Alarm SHALL ignore a switch press that lasts less than 2000 ms and the switch press that opened the Help_Alarm.
12. WHILE the Help_Alarm is open, THE Signal_Router SHALL send no `SignalEvent` to the decoders or the Scanner.
13. WHEN the Help_Alarm closes, THE App SHALL stop the Bell_Sound and the vibration, discard any partial symbol or pending count, and return focus to the element that had focus before the alarm opened.
14. IF the Help_Alarm opens while the Bell_Sound cannot play because audio is blocked by the browser, THEN THE Help_Alarm SHALL keep the visual alarm and retry the Bell_Sound on the next user input.
15. THE Settings_Panel SHALL show a "Test alarm" button that opens the Help_Alarm with a label stating it is a test.
16. WHILE the Spell Screen is active, THE Long_Hold_Detector SHALL use a Hold_Threshold that is the larger of the Long_Hold_Time and the current `longHoldMs` of the `MorseDecoder`, so that a dash of a slow user does not open the Help_Alarm.

### Requirement 10: Phrase board and scanning

**User Story:** As a speaker, I want to speak a ready-made phrase with a single press, so that I can say common things with little effort.

#### Acceptance Criteria

1. THE Phrase_Board SHALL ship with 9 default Phrases, each in English and Romanian, covering needs, feelings and answers, including "I'm in pain", "Water, please", "Thank you" and "I love you".
2. THE Phrase_Board SHALL show each Phrase in the language selected for speech.
3. WHILE the Phrase_Board is active and no dialog is open, THE Scanner SHALL move the highlight to the next Phrase every Scan_Interval and return to the first Phrase after the last.
4. WHEN a switch `down` `SignalEvent` arrives while the Phrase_Board is active, THE Speech_Adapter SHALL speak the highlighted Phrase and THE Phrase_Board SHALL show the spoken Phrase in the Message_Display area.
5. WHEN a Phrase is spoken, THE Scanner SHALL restart the Scan_Interval from the first Phrase.
6. WHEN the user clicks or taps a Phrase, or presses Enter while a Phrase has keyboard focus, THE Speech_Adapter SHALL speak that Phrase.
7. WHEN the user activates the "Pause scanning" control, THE Scanner SHALL stop moving the highlight until the user activates "Resume scanning".
8. WHILE the operating system reports `prefers-reduced-motion: reduce`, THE Scanner SHALL mark the highlighted Phrase with a thick outline and a text marker and use no animated transition.
9. THE Settings_Panel SHALL offer a Scan_Interval from 0.5 to 10 seconds.
10. WHEN the caregiver activates "Edit phrases", THE App SHALL show a form in which the caregiver can change the English and Romanian text of each of the 9 Phrases.
11. WHEN the caregiver saves the form, THE Store SHALL replace the Phrases and the Phrase_Board SHALL show them.
12. IF the caregiver saves a Phrase with an empty text in either language, THEN THE App SHALL keep the form open, mark the empty field and show a plain-text message naming the field.
13. WHEN the caregiver activates "Restore defaults" and confirms, THE Store SHALL replace the Phrases with the 9 default Phrases.
14. WHILE the Phrase edit form is open, THE Signal_Router SHALL send no switch `SignalEvent` to the Scanner.
15. THE Phrase_Board SHALL show a Telegraph_Key, and WHEN the Phrase_Board becomes active, THE App SHALL move focus to that Telegraph_Key.

### Requirement 11: Word suggestions

**User Story:** As a speaker, I want suggested words while I spell, so that I use fewer signals per message.

#### Acceptance Criteria

1. THE Suggestion_Engine SHALL return at most 3 suggestions for a prefix, a language and a Personal_Vocabulary.
2. FOR ALL prefixes, THE Suggestion_Engine SHALL return only words whose Folded_Form starts with the Folded_Form of the prefix.
3. FOR ALL prefixes, THE Suggestion_Engine SHALL return no two suggestions with the same Folded_Form and the same spelling.
4. WHEN the prefix is empty, THE Suggestion_Engine SHALL return no suggestions.
5. THE Suggestion_Engine SHALL keep Romanian diacritics in the returned word, so that the prefix STA can return "stă".
6. WHEN a word list or a Personal_Vocabulary entry contains the cedilla forms ş or ţ, THE Suggestion_Engine SHALL normalise them to the comma-below forms ș and ț.
7. FOR ALL Personal_Vocabulary entries with use counts, a word with a higher use count SHALL rank above a word with a lower use count when both match the prefix and both are in the same source.
8. FOR ALL prefixes, THE Suggestion_Engine SHALL rank Personal_Vocabulary words above Word_List words, and rank Word_List words by their frequency order.
9. THE Suggestion_Engine SHALL return the same result for the same inputs.
10. THE App SHALL bundle one Word_List of 3,000 words for English and one for Romanian, built by a script in `scripts/` from hermitdave/FrequencyWords and stored in `data/`.
11. THE file `data/README.md` SHALL name the source, the license (CC BY-SA 4.0), the source URL, the retrieval date and the filtering applied.
12. WHEN the Composer buffer changes on the Spell Screen, THE App SHALL show the suggestions for the current word, using the speech language as the language of the Word_List, in a list below the Message_Display.
13. WHEN the `MorseDecoder` emits an ACCEPT_SUGGESTION command and a suggestion is selected, THE App SHALL call `replaceCurrentWord` on the Composer with the selected suggestion in upper case, append a space, and add the word to the Personal_Vocabulary.
14. WHEN the `MorseDecoder` emits a NEXT_SUGGESTION command, THE App SHALL move the selection to the next suggestion and wrap to the first after the last.
15. WHEN the buffer's current word changes, THE App SHALL select the first suggestion.
16. IF the `MorseDecoder` emits an ACCEPT_SUGGESTION command and no suggestion is available, THEN THE App SHALL leave the Composer buffer unchanged.
17. WHEN a word is completed by a SPACE token, THE App SHALL add the word to the Personal_Vocabulary or increase its use count by 1.
18. THE Suggestion_Engine SHALL contain only deterministic code with no DOM access, no timers and no randomness.
19. THE Composer in `src/core/composer` SHALL provide a pure method `replaceCurrentWord(word)` that replaces only the last word of the buffer with `word`.
20. FOR ALL buffers and words, `replaceCurrentWord(word)` SHALL leave every character of the buffer before the last word identical.

### Requirement 12: Persistence

**User Story:** As a speaker, I want my settings, phrases and draft to survive a reload, so that an accidental refresh loses nothing.

#### Acceptance Criteria

1. WHEN the Store changes the settings, the Phrases, the draft, the Personal_Vocabulary or the Message_History, THE Storage_Adapter SHALL write the changed value to `localStorage` under a key that starts with `spirit-telegraph.`.
2. WHEN the App starts, THE Store SHALL load the saved settings, Phrases, draft, Personal_Vocabulary and Message_History from the Storage_Adapter.
3. WHEN the App starts with a saved draft, THE Composer SHALL start with the draft as its buffer.
4. THE Store SHALL keep the last 50 messages in the Message_History and drop the oldest when the 51st is added.
5. IF `localStorage` throws on read or write, THEN THE Storage_Adapter SHALL return the default value or skip the write, and THE App SHALL continue to work and show a plain-text notice that settings will not be saved.
6. IF a saved value is not valid JSON or does not match the expected shape, THEN THE Storage_Adapter SHALL return the default value for that key and leave the other keys unchanged.
7. FOR ALL valid settings objects, serialising then parsing the saved text SHALL return an equal settings object.
8. THE Settings_Panel SHALL offer a "Reset to defaults" button that, after confirmation, restores the default settings and keeps the Phrases, draft and Message_History.
9. THE Spell Screen SHALL show the Message_History in a list that the caregiver can open, with each entry showing its text and a button to put the text back in the Composer.

### Requirement 13: Quality gates and deployment

**User Story:** As a maintainer, I want every push to main checked and published, so that the live App is always the tested App.

#### Acceptance Criteria

1. THE CI_Workflow SHALL run on every push to the `main` branch.
2. THE CI_Workflow SHALL run `npm ci`, `npm run lint`, `npm test` and `npm run build` in that order and stop at the first failing step.
3. WHEN all CI_Workflow checks pass, THE CI_Workflow SHALL publish the `dist` directory to GitHub Pages.
4. THE Vite configuration SHALL set `base` to `/spirit-telegraph/`.
5. THE App SHALL make no network request at runtime except for its own static assets.
6. THE project SHALL enable the `jsx-a11y` ESLint rules and run with zero lint errors.
7. THE `src/core/prediction` module SHALL have fast-check property tests for the properties in Requirement 11 criteria 1 to 3, 6, 7 and 9, and the Composer `replaceCurrentWord` property of Requirement 11 criterion 20, each running 100 to 200 runs.
8. THE project SHALL have a Playwright smoke test of the Spell flow that uses only keyboard input and an axe check on each Screen.
9. WHEN `npm test`, `npm run lint` and `npm run build` run, THE project SHALL complete each with exit code 0.
10. THE project SHALL list the Dev_Dependencies in `devDependencies` of `package.json` and the Font_Packages in `dependencies`.
11. THE Vitest configuration SHALL run React component tests in the `jsdom` environment.

### Requirement 14: Keyboard-only acceptance flows

**User Story:** As a first-time user with one switch, I want to complete the main tasks with the Space key only, so that I can use the App with my assistive switch.

#### Acceptance Criteria

1. WHEN a tester with a fresh browser profile spells "HELLO" with only the Space key on the Spell Screen and presses the SPEAK pattern, THE App SHALL show HELLO in the Message_Display and speak HELLO.
2. WHEN a tester gives one Space press on the Yes_No_Screen and waits for the settle window, THE App SHALL show YES, and WHEN the tester gives two Space presses, THE App SHALL show NO.
3. WHEN a tester holds Space for the Long_Hold_Time, THE App SHALL open the Help_Alarm, and WHEN the tester holds Space for 2 seconds, THE App SHALL close the Help_Alarm.
4. WHEN a tester opens the Phrase_Board, THE App SHALL let the tester speak a Phrase with one Space press while the Phrase is highlighted.
5. THE App SHALL let a tester reach the Spell, Yes/No and Phrases Screens with the Tab key, the arrow keys and Enter or Space only.
6. THE project SHALL include a Playwright MCP verification of criteria 1 to 5 in a real browser with keyboard input only, and record the result in `docs/kiro-journal.md`.
