export type SpeechLanguage = 'en' | 'ro-RO';
export type AnswerValue = 'yes' | 'no';

/** Words spoken for a Yes/No answer, by speech language. Implements speak-app R8.3, R8.4 */
export const SPOKEN_ANSWERS: Readonly<Record<SpeechLanguage, Readonly<Record<AnswerValue, string>>>> = {
  en: { yes: 'Yes', no: 'No' },
  'ro-RO': { yes: 'Da', no: 'Nu' },
};

/** Implements speak-app R8.3, R8.4 */
export function spokenAnswer(language: SpeechLanguage, answer: AnswerValue): string {
  return SPOKEN_ANSWERS[language][answer];
}
