import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { t } from '@/i18n/t';
import type { SpeechAdapter } from '@/output/speech';
import { MessageDisplay } from '@/ui/MessageDisplay';
import { PhraseEditor } from './PhraseEditor';
import type { Scanner } from './scanner';
import { useAppStore } from './store';
import { useVoices } from './use-voices';

export interface PhraseBoardProps {
  readonly scanner: Scanner;
  readonly speech: SpeechAdapter;
  /** True while the edit form is open; lifted to the App so the router can block input. */
  readonly editing: boolean;
  readonly onEditingChange: (editing: boolean) => void;
}

/**
 * Phrase_Board: 9 phrases in the speech language, scanned by the Scanner. A switch `down`
 * (through the Scanner), a click, a tap or Enter on a phrase speaks it and shows it in the
 * message area. The highlight is a thick outline plus a text marker and never animates.
 * The Telegraph_Key is rendered by the App.
 *
 * Implements speak-app R10.1, R10.2, R10.3, R10.4, R10.5, R10.6, R10.7, R10.8, R10.10, R7.4, R7.8
 */
export function PhraseBoard({ scanner, speech, editing, onEditingChange }: PhraseBoardProps) {
  const lang = useAppStore((s) => s.settings.uiLanguage);
  const speechLanguage = useAppStore((s) => s.settings.speechLanguage);
  const voiceURI = useAppStore((s) => s.settings.voiceURI);
  const rate = useAppStore((s) => s.settings.rate);
  const phrases = useAppStore((s) => s.phrases);

  const index = useSyncExternalStore(
    (listener) => scanner.subscribe(listener),
    () => scanner.getIndex(),
  );
  const paused = useSyncExternalStore(
    (listener) => scanner.subscribe(listener),
    () => scanner.isPaused(),
  );

  const [spoken, setSpoken] = useState('');
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasEditing = useRef(false);

  const phraseField: 'ro' | 'en' = speechLanguage === 'ro-RO' ? 'ro' : 'en';
  const latest = useRef({ phrases, phraseField, speechLanguage, voiceURI, rate });
  useEffect(() => {
    latest.current = { phrases, phraseField, speechLanguage, voiceURI, rate };
  });

  const speakPhrase = (i: number) => {
    const current = latest.current;
    const text = current.phrases[i]?.[current.phraseField];
    if (text === undefined) return;
    speech.speak(text, {
      lang: current.speechLanguage,
      voiceURI: current.voiceURI,
      rate: current.rate,
    });
    setSpoken(text);
  };
  const speakRef = useRef(speakPhrase);
  useEffect(() => {
    speakRef.current = speakPhrase;
  });

  useEffect(() => {
    scanner.reset();
    const off = scanner.onSelect((i) => speakRef.current(i));
    return () => {
      off();
      scanner.reset();
    };
  }, [scanner]);

  // Return focus to "Edit phrases" when the form closes.
  useEffect(() => {
    if (wasEditing.current && !editing) editButtonRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const onPhraseClick = (i: number) => {
    speakPhrase(i);
    scanner.restart();
  };

  const { noVoice } = useVoices(speech, speechLanguage);

  return (
    <div className="phrase-board">
      <div aria-live="polite" data-testid="phrase-message">
        <MessageDisplay
          text={spoken}
          idleText={t(lang, 'phrases.message.idle')}
          label={t(lang, 'spell.message')}
        />
      </div>

      {editing ? (
        <PhraseEditor lang={lang} onClose={() => onEditingChange(false)} />
      ) : (
        <>
          <div className="phrase-controls">
            <button
              type="button"
              className="app-button"
              aria-pressed={paused}
              onClick={() => (paused ? scanner.resume() : scanner.pause())}
            >
              {t(lang, paused ? 'phrases.resume' : 'phrases.pause')}
            </button>
            <button
              type="button"
              className="app-button"
              ref={editButtonRef}
              onClick={() => onEditingChange(true)}
            >
              {t(lang, 'phrases.edit')}
            </button>
          </div>
          <ul className="phrase-list" aria-label={t(lang, 'phrases.list')}>
            {phrases.map((phrase, i) => {
              const highlighted = i === index;
              return (
                <li key={i}>
                  <button
                    type="button"
                    className={`phrase-item${highlighted ? ' phrase-item-highlight' : ''}`}
                    aria-current={highlighted ? 'true' : undefined}
                    lang={phraseField}
                    onClick={() => onPhraseClick(i)}
                  >
                    {highlighted && (
                      <span className="phrase-marker">{t(lang, 'phrases.marker')} </span>
                    )}
                    {phrase[phraseField]}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {noVoice && <p className="app-notice" role="status">{t(lang, 'notice.voice')}</p>}
      {!speech.isSupported() && <p className="app-notice">{t(lang, 'notice.noSpeech')}</p>}
    </div>
  );
}
