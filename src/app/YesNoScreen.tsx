import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { AnswerToken } from '@/core/signal/types';
import { t } from '@/i18n/t';
import { spokenAnswer } from '@/i18n/spoken-answers';
import type { SpeechAdapter } from '@/output/speech';
import type { AnswerBus } from './answer-bus';
import { useAppStore } from './store';
import { useVoices } from './use-voices';

/** Number of answers kept in the Answer_History (R8.6). */
export const ANSWER_HISTORY_LIMIT = 5;

export interface AnswerEntry {
  readonly id: number;
  readonly question: string;
  readonly value: AnswerToken['value'];
  /** Epoch ms when the answer was shown. */
  readonly at: number;
}

export interface YesNoScreenProps {
  readonly bus: AnswerBus;
  readonly speech: SpeechAdapter;
  /** The App's Telegraph_Key; Enter in the question field moves focus here (R8.10). */
  readonly keyRef: RefObject<HTMLButtonElement | null>;
}

/**
 * Yes/No screen: optional question, big YES (green check) or NO (orange cross), spoken
 * answer, polite announcement and the last 5 answers. The Telegraph_Key is rendered by the App.
 *
 * Implements speak-app R8.1, R8.3, R8.4, R8.5, R8.6, R8.8, R8.9, R8.10, R7.4
 */
export function YesNoScreen({ bus, speech, keyRef }: YesNoScreenProps) {
  const lang = useAppStore((s) => s.settings.uiLanguage);
  const speechLanguage = useAppStore((s) => s.settings.speechLanguage);
  const voiceURI = useAppStore((s) => s.settings.voiceURI);
  const rate = useAppStore((s) => s.settings.rate);
  const knockEnabled = useAppStore((s) => s.settings.knockEnabled);

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<AnswerToken['value'] | null>(null);
  const [entries, setEntries] = useState<readonly AnswerEntry[]>([]);
  const questionRef = useRef<HTMLInputElement | null>(null);
  const nextId = useRef(0);
  const latestQuestion = useRef(question);
  useEffect(() => {
    latestQuestion.current = question;
  });

  useEffect(() => {
    return bus.onAnswer((token) => {
      setAnswer(token.value);
      const id = nextId.current;
      nextId.current += 1;
      const entry: AnswerEntry = {
        id,
        question: latestQuestion.current.trim(),
        value: token.value,
        at: Date.now(),
      };
      setEntries((list) => [entry, ...list].slice(0, ANSWER_HISTORY_LIMIT));
      speech.speak(spokenAnswer(speechLanguage, token.value), {
        lang: speechLanguage,
        voiceURI,
        rate,
      });
    });
  }, [bus, speech, speechLanguage, voiceURI, rate]);

  const onQuestionKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    keyRef.current?.focus();
  };

  const newQuestion = () => {
    setAnswer(null);
    setQuestion('');
    questionRef.current?.focus();
  };

  const { noVoice } = useVoices(speech, speechLanguage);
  const answerText =
    answer === null ? '' : t(lang, answer === 'yes' ? 'yesno.yes' : 'yesno.no');

  return (
    <div className="yesno-screen">
      <label className="settings-field" htmlFor="yesno-question">
        {t(lang, 'yesno.question.label')}
      </label>
      <input
        id="yesno-question"
        ref={questionRef}
        type="text"
        className="settings-input yesno-question"
        value={question}
        aria-describedby="yesno-question-hint"
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={onQuestionKeyDown}
      />
      <p id="yesno-question-hint" className="yesno-hint-small">
        {t(lang, 'yesno.question.hint')}
      </p>
      <p className="yesno-hint">{t(lang, 'yesno.hint')}</p>
      {knockEnabled && (
        <p className="yesno-hint" data-testid="yesno-knock-hint">
          {t(lang, 'knock.yesnoHint')}
        </p>
      )}

      <div
        className={`yesno-answer${answer === null ? '' : ` yesno-answer-${answer}`}`}
        aria-live="polite"
        aria-label={t(lang, 'yesno.answer')}
        role="region"
        data-testid="yesno-answer"
      >
        {answer === null ? (
          <span className="yesno-waiting">{t(lang, 'yesno.waiting')}</span>
        ) : (
          <>
            <span aria-hidden="true" className="yesno-icon">
              {answer === 'yes' ? '✓' : '✕'}
            </span>
            <span>{answerText}</span>
          </>
        )}
      </div>

      <button type="button" className="app-button yesno-new" onClick={newQuestion}>
        {t(lang, 'yesno.newQuestion')}
      </button>

      <h3>{t(lang, 'yesno.history.title')}</h3>
      {entries.length === 0 ? (
        <p>{t(lang, 'yesno.history.empty')}</p>
      ) : (
        <ul className="yesno-history" data-testid="yesno-history">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span aria-hidden="true">{entry.value === 'yes' ? '✓ ' : '✕ '}</span>
              <strong>{t(lang, entry.value === 'yes' ? 'yesno.yes' : 'yesno.no')}</strong>
              {' · '}
              {entry.question === '' ? t(lang, 'yesno.history.noQuestion') : entry.question}
              {' · '}
              <time dateTime={new Date(entry.at).toISOString()}>
                {new Date(entry.at).toLocaleTimeString(lang)}
              </time>
            </li>
          ))}
        </ul>
      )}

      {noVoice && <p className="app-notice" role="status">{t(lang, 'notice.voice')}</p>}
      {!speech.isSupported() && <p className="app-notice">{t(lang, 'notice.noSpeech')}</p>}
    </div>
  );
}
