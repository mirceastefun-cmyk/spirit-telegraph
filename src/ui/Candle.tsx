import './spell-feedback.css';

/** Flame that changes brightness only (no motion). Implements speak-app R5.3 */
export function Candle({ lit, label }: { readonly lit: boolean; readonly label: string }) {
  return (
    <div
      className="candle"
      data-testid="candle"
      data-lit={lit ? 'true' : 'false'}
      role="img"
      aria-label={label}
    >
      <span className="candle-flame" aria-hidden="true" />
      <span className="candle-body" aria-hidden="true" />
    </div>
  );
}
