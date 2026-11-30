import './spell-feedback.css';

/** Polite live region that announces the last decoded letter. Implements speak-app R5.7 */
export function LetterAnnouncer({
  letter,
  count,
}: {
  readonly letter: string;
  readonly count: number;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="visually-hidden"
      data-testid="letter-announcer"
    >
      <span key={count}>{letter}</span>
    </div>
  );
}
