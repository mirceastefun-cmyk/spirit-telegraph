import './spell-feedback.css';

/** Paper strip that prints dots, dashes and separators. Implements speak-app R5.1, R5.2 */
export function TickerTape({
  marks,
  label,
}: {
  readonly marks: readonly string[];
  readonly label: string;
}) {
  return (
    <div className="ticker-tape" data-testid="ticker-tape" aria-label={label} role="img">
      {marks.join(' ')}
    </div>
  );
}
