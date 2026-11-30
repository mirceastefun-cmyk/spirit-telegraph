export type SpeechLanguage = 'en' | 'ro-RO';
export type AnswerValue = 'yes' | 'no';

/** Words spoken for a Yes/No answer, by speech language. Implements speak-app R8.3, R8.4 */
export const SPOKEN_ANSWERS: Readonly<
  Record<SpeechLanguage, Readonly<Record<AnswerValue, string>>>
> = {
  en: { yes: 'Yes', no: 'No' },
  'ro-RO': { yes: 'Da', no: 'Nu' },
};

/** Sentence spoken by the "Test voice" button, by speech language. Implements speak-app R7.6 */
export const SAMPLE_SENTENCES: Readonly<Record<SpeechLanguage, string>> = {
  en: 'This is how I sound. Knock twice if you can hear me.',
  'ro-RO': 'Așa sună vocea mea. Bate de două ori dacă mă auzi.',
};

/** Sentence spoken once when the Help alarm opens. Implements speak-app R9.8 */
export const HELP_SPOKEN: Readonly<Record<SpeechLanguage, string>> = {
  en: 'Help needed',
  'ro-RO': 'Ajutor necesar',
};

/** Implements speak-app R8.3, R8.4 */
export function spokenAnswer(language: SpeechLanguage, answer: AnswerValue): string {
  return SPOKEN_ANSWERS[language][answer];
}
