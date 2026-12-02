import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Composer } from '@/core/composer/composer';
import type { ComposerEvent } from '@/core/composer/composer';
import { foldDiacritics, suggest } from '@/core/prediction/suggestion-engine';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { Thresholds, Token } from '@/core/signal/types';
import { t } from '@/i18n/t';
import type { Sounder } from '@/output/sounder';
import type { SpeechAdapter } from '@/output/speech';
import type { Vibration } from '@/output/vibration';
import { Candle } from '@/ui/Candle';
import { LetterAnnouncer } from '@/ui/LetterAnnouncer';
import { MessageDisplay } from '@/ui/MessageDisplay';
import { TickerTape } from '@/ui/TickerTape';
import { useRequestCalibration } from './calibration-context';
import { CheatSheet } from './CheatSheet';
import { ClearDialog } from './ClearDialog';
import { MessageHistoryList } from './MessageHistoryList';
import type { SpellBus } from './spell-bus';
import { useAppStore } from './store';
import { useVoices } from './use-voices';
import { SuggestionList } from './SuggestionList';
import { TapGrid } from './TapGrid';
import { useCandle } from './use-candle';
import { wordListFor } from './word-lists';

export const DOT_MARK = '·';
export const DASH_MARK = '–';
export const SEPARATOR_MARK = '/';
const MAX_MARKS = 60;

/** The text after the last space. */
const currentWordOf = (buffer: string): string => buffer.slice(buffer.lastIndexOf(' ') + 1);

export interface SpellScreenProps {
  readonly bus: SpellBus;
  readonly speech: SpeechAdapter;
  readonly sounder: Sounder;
  readonly vibration: Vibration;
  /** Called on the Composer `help-requested` event. Must be stable (useCallback). */
  readonly onHelpRequested: () => void;
  /**
   * The App's Telegraph_Key. In Caregiver_View focus stays on it so the switch sensor
   * keeps receiving Space and Enter (R6.10).
   */
  readonly keyRef?: RefObject<HTMLButtonElement | null>;
}

/**
 * Spell screen: decoded tokens feed the Composer; feedback via ticker tape, candle,
 * message display and letter announcer.
 *
 * Implements speak-app R5.1-R5.12, R6.3, R6.4, R6.11, R7.4, R7.8, R12.3
 */
export function SpellScreen({
  bus,
  speech,
  sounder,
  vibration,
  onHelpRequested,
  keyRef,
}: SpellScreenProps) {
  const lang = useAppStore((s) => s.settings.uiLanguage);
  const speechLanguage = useAppStore((s) => s.settings.speechLanguage);
  const voiceURI = useAppStore((s) => s.settings.voiceURI);
  const rate = useAppStore((s) => s.settings.rate);
  const sounderOn = useAppStore((s) => s.settings.sounderOn);
  const vibrationOn = useAppStore((s) => s.settings.vibrationOn);
  // Knock-input R13.3: the grid shows while tap spelling and knock input are both on.
  const showGrid = useAppStore((s) => s.settings.tapSpellingEnabled && s.settings.knockEnabled);
  const [tapProgress, setTapProgress] = useState({ row: 0, col: 0 });

  // R12.3: the Composer starts from the saved draft.
  const [composer] = useState(() => {
    const c = new Composer();
    c.replaceCurrentWord(useAppStore.getState().draft);
    return c;
  });
  const [buffer, setBuffer] = useState(() => composer.buffer);
  const [marks, setMarks] = useState<string[]>([]);
  const [hint, setHint] = useState(false);
  const [nothing, setNothing] = useState(false);
  const [announce, setAnnounce] = useState({ letter: '', count: 0 });
  const { lit, flare } = useCandle();
  const history = useAppStore((s) => s.messageHistory);

  const [clearText, setClearText] = useState<string | null>(null);
  const [cheatOpen, setCheatOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [caregiver, setCaregiver] = useState(false);
  // True while the CLEAR dialog is open: decoded tokens are dropped (R6.5-R6.8).
  const dialogOpenRef = useRef(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const caregiverToggleRef = useRef<HTMLButtonElement | null>(null);
  const calibrateRef = useRef<HTMLButtonElement | null>(null);
  const requestCalibration = useRequestCalibration();
  const caregiverCloseRef = useRef<HTMLButtonElement | null>(null);
  const wasCaregiver = useRef(false);

  // R11.12-R11.15: suggestions for the current word; the first is selected whenever
  // the current word changes.
  const vocabulary = useAppStore((s) => s.personalVocabulary);
  const [selected, setSelectedState] = useState(0);
  const selectedRef = useRef(0);
  const lastWordRef = useRef(currentWordOf(composer.buffer));
  const setSelected = useCallback((index: number) => {
    selectedRef.current = index;
    setSelectedState(index);
  }, []);
  const syncWord = useCallback(
    (buf: string) => {
      const word = currentWordOf(buf);
      if (word === lastWordRef.current) return;
      lastWordRef.current = word;
      setSelected(0);
    },
    [setSelected],
  );
  // Speak-fixes R2.1, R2.2, R2.7: suggestions of the Finished_Word, shown after Auto_Space
  // with no time limit.
  const [kept, setKeptState] = useState<{
    words: string[];
    selected: number;
    /** The finished word; recorded in the vocabulary only when another symbol clears the list. */
    finished: string;
  } | null>(null);
  const keptRef = useRef(kept);
  const setKept = useCallback((value: typeof kept) => {
    keptRef.current = value;
    setKeptState(value);
  }, []);
  // Speak-fixes R2.9: announce when Kept_Suggestions appear or go away.
  const [keptNote, setKeptNote] = useState<'shown' | 'cleared' | null>(null);
  const keptPresent = kept !== null;
  const wasKeptPresent = useRef(keptPresent);
  useEffect(() => {
    if (wasKeptPresent.current === keptPresent) return;
    wasKeptPresent.current = keptPresent;
    setKeptNote(keptPresent ? 'shown' : 'cleared');
  }, [keptPresent]);
  const suggestions = useMemo(
    () => suggest(currentWordOf(buffer), wordListFor(speechLanguage), vocabulary),
    [buffer, speechLanguage, vocabulary],
  );

  // R6.10: in Caregiver_View focus stays on the Telegraph_Key (kept mounted under the
  // overlay) so the switch sensor still sees Space and Enter. The close control stays
  // reachable with Tab, Escape and the pointer.
  useEffect(() => {
    if (caregiver) {
      const key = keyRef?.current;
      if (key) key.focus();
      else caregiverCloseRef.current?.focus();
    } else if (wasCaregiver.current) caregiverToggleRef.current?.focus();
    wasCaregiver.current = caregiver;
  }, [caregiver, keyRef]);

  useEffect(() => {
    if (!caregiver) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dialogOpenRef.current) setCaregiver(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [caregiver]);

  // The caregiver's route to the CLEAR dialog; focus returns to the Telegraph_Key.
  const openClearDialog = () => {
    returnFocusRef.current = keyRef?.current ?? null;
    dialogOpenRef.current = true;
    setClearText(composer.buffer);
  };
  const closeDialog = () => {
    dialogOpenRef.current = false;
    setClearText(null);
    returnFocusRef.current?.focus();
  };
  const confirmClear = () => {
    composer.confirmClear();
    setBuffer(composer.buffer);
    syncWord(composer.buffer);
    useAppStore.getState().setDraft(composer.buffer);
    closeDialog();
  };
  const putBack = (text: string) => {
    composer.confirmClear();
    composer.replaceCurrentWord(text);
    setBuffer(composer.buffer);
    syncWord(composer.buffer);
    useAppStore.getState().setDraft(composer.buffer);
  };

  useEffect(() => {
    let downAt: number | null = null;
    const addMark = (mark: string) => setMarks((m) => [...m, mark].slice(-MAX_MARKS));

    const onSignal = (event: SignalEvent, thresholds: Thresholds | null) => {
      if (event.type === 'down') {
        downAt = event.t;
        flare();
        if (sounderOn) sounder.click('down');
        if (vibrationOn) vibration.pulse();
      } else if (event.type === 'up') {
        if (sounderOn) sounder.click('up');
        if (downAt !== null) {
          const limit = thresholds?.dotDashThreshold ?? Number.POSITIVE_INFINITY;
          addMark(event.t - downAt < limit ? DOT_MARK : DASH_MARK);
          downAt = null;
        }
      } else {
        // Two-switch pulse: channel 0 is a dot, channel 1 a dash.
        flare();
        addMark(event.channel === 1 ? DASH_MARK : DOT_MARK);
      }
    };

    const currentSuggestions = () =>
      suggest(
        currentWordOf(composer.buffer),
        wordListFor(speechLanguage),
        useAppStore.getState().personalVocabulary,
      );

    const handleEvent = (e: ComposerEvent) => {
      switch (e.type) {
        case 'letter-added':
          setAnnounce((a) => ({ letter: e.char, count: a.count + 1 }));
          break;
        case 'speak-requested': {
          const text = e.text.trim();
          if (text === '') {
            setNothing(true);
            break;
          }
          speech.speak(text, { lang: speechLanguage, voiceURI, rate });
          useAppStore.getState().addMessage(text, Date.now());
          break;
        }
        case 'clear-requested':
          returnFocusRef.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
          dialogOpenRef.current = true;
          setClearText(e.text);
          break;
        case 'help-requested':
          onHelpRequested();
          break;
        case 'word-completed':
          // R11.17: a SPACE completes the word.
          // Speak-fixes R2.1, R2.2: keep the finished word's suggestions and selection,
          // without the finished word itself. With a kept list the finished word is recorded
          // only when another symbol clears it; accepting records the accepted word instead.
          {
            const all = suggest(
              e.word,
              wordListFor(speechLanguage),
              useAppStore.getState().personalVocabulary,
              4,
            ).slice(0, 3);
            const own = foldDiacritics(e.word);
            const words = all.filter((w) => foldDiacritics(w) !== own);
            if (words.length > 0) {
              const index = words.indexOf(all[selectedRef.current] ?? '');
              setKept({ words, selected: Math.max(0, index), finished: e.word });
            } else {
              useAppStore.getState().recordWord(e.word);
              setKept(null);
            }
          }
          break;
        case 'suggestion-next': {
          const k = keptRef.current;
          if (k) {
            // Speak-fixes R2.5: cycle the kept suggestions, wrapping after the last.
            setKept({ ...k, selected: (k.selected + 1) % k.words.length });
            break;
          }
          const list = currentSuggestions();
          if (list.length > 0) setSelected((selectedRef.current + 1) % list.length);
          break;
        }
        case 'suggestion-accept': {
          // R11.13, R11.16: with no suggestion, nothing changes.
          const k = keptRef.current;
          // Speak-fixes R2.3, R2.8: the kept list replaces the Finished_Word.
          const word = k ? k.words[k.selected] : currentSuggestions()[selectedRef.current];
          if (word === undefined) break;
          const upper = word.toUpperCase();
          if (k && composer.buffer.endsWith(' ')) {
            composer.apply({ kind: 'command', name: 'BACKSPACE' });
          }
          composer.replaceCurrentWord(upper);
          composer.apply({ kind: 'space' });
          setKept(null);
          // Only the accepted word is recorded.
          useAppStore.getState().recordWord(upper);
          break;
        }
        default:
          break;
      }
    };

    const onTokens = (tokens: Token[]) => {
      for (const token of tokens) {
        if (dialogOpenRef.current) break;
        // Speak-fixes R2.6: letters, digits, punctuation and other commands clear the kept
        // suggestions; a space token and the two suggestion commands do not.
        const keepsList =
          token.kind === 'space' ||
          (token.kind === 'command' &&
            (token.name === 'ACCEPT_SUGGESTION' ||
              token.name === 'NEXT_SUGGESTION' ||
              token.name === 'SPACE'));
        const pending = keptRef.current;
        if (pending && !keepsList) {
          useAppStore.getState().recordWord(pending.finished);
          setKept(null);
        }
        setHint(token.kind === 'unknown');
        setNothing(false);
        addMark(SEPARATOR_MARK);
        for (const e of composer.apply(token)) handleEvent(e);
        syncWord(composer.buffer);
      }
      setBuffer(composer.buffer);
      useAppStore.getState().setDraft(composer.buffer);
    };

    const offSignal = bus.onSignal(onSignal);
    const offTokens = bus.onTokens(onTokens);
    return () => {
      offSignal();
      offTokens();
    };
  }, [
    bus,
    composer,
    speech,
    sounder,
    vibration,
    onHelpRequested,
    flare,
    setSelected,
    setKept,
    syncWord,
    sounderOn,
    vibrationOn,
    speechLanguage,
    voiceURI,
    rate,
  ]);

  useEffect(
    () =>
      bus.onProgress((p) =>
        setTapProgress(
          p.phase === 'idle'
            ? { row: 0, col: 0 }
            : { row: p.row, col: p.phase === 'column' ? p.column : 0 },
        ),
      ),
    [bus],
  );

  const { noVoice } = useVoices(speech, speechLanguage);

  const messageDisplay = (
    <MessageDisplay
      text={buffer}
      idleText={t(lang, 'screen.spell.placeholder')}
      label={t(lang, 'spell.message')}
    />
  );

  // R6.9, R6.10: only the Message_Display and a close control; announcer, Help alarm
  // and switch input (window listeners in App) stay active.
  if (caregiver) {
    return (
      <div className="spell-screen">
        <div className="caregiver-view">
          {messageDisplay}
          <button
            type="button"
            className="app-button caregiver-close"
            ref={caregiverCloseRef}
            onClick={() => setCaregiver(false)}
          >
            {t(lang, 'caregiver.close')}
          </button>
        </div>
        <LetterAnnouncer letter={announce.letter} count={announce.count} />
        {clearText !== null && (
          <ClearDialog lang={lang} text={clearText} onClear={confirmClear} onKeep={closeDialog} />
        )}
      </div>
    );
  }

  return (
    <div className="spell-screen">
      <div className="spell-feedback-row">
        <Candle lit={lit} label={t(lang, 'spell.candle')} />
        <TickerTape marks={marks} label={t(lang, 'spell.tape')} />
      </div>
      {messageDisplay}
      <LetterAnnouncer letter={announce.letter} count={announce.count} />
      <button
        type="button"
        className="app-button spell-calibrate"
        ref={calibrateRef}
        onClick={() => requestCalibration(keyRef?.current ?? calibrateRef.current)}
      >
        {t(lang, 'calibration.open')}
      </button>
      <SuggestionList
        lang={lang}
        suggestions={kept ? kept.words : suggestions}
        selected={kept ? kept.selected : selected}
      />
      {showGrid && <TapGrid row={tapProgress.row} col={tapProgress.col} lang={lang} />}
      <p className="visually-hidden" aria-live="polite" data-testid="kept-announcer">
        {keptNote === null ? '' : t(lang, `suggest.kept.${keptNote}`)}
      </p>
      <div className="spell-tools">
        <button
          type="button"
          className="app-button"
          aria-expanded={cheatOpen}
          onClick={() => setCheatOpen((o) => !o)}
        >
          {t(lang, 'cheat.toggle')}
        </button>
        <button
          type="button"
          className="app-button"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((o) => !o)}
        >
          {t(lang, 'history.toggle')}
        </button>
        <button type="button" className="app-button" onClick={openClearDialog}>
          {t(lang, 'clear.open')}
        </button>
        <button
          type="button"
          className="app-button"
          ref={caregiverToggleRef}
          onClick={() => setCaregiver(true)}
        >
          {t(lang, 'caregiver.open')}
        </button>
      </div>
      {cheatOpen && <CheatSheet lang={lang} />}
      {historyOpen && <MessageHistoryList lang={lang} entries={history} onPutBack={putBack} />}
      {clearText !== null && (
        <ClearDialog lang={lang} text={clearText} onClear={confirmClear} onKeep={closeDialog} />
      )}
      {hint && (
        <p role="status" className="spell-hint app-notice">
          {t(lang, 'spell.hint.unknown')}
        </p>
      )}
      {nothing && (
        <p role="status" className="spell-hint">
          {t(lang, 'spell.nothing')}
        </p>
      )}
      {noVoice && <p className="app-notice" role="status">{t(lang, 'notice.voice')}</p>}
      {!speech.isSupported() && <p className="app-notice">{t(lang, 'notice.noSpeech')}</p>}
    </div>
  );
}
