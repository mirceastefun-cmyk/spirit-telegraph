import './spell-feedback.css';

/** Huge-type message area, Special Elite, at least 48 px. Implements speak-app R5.6 */
export function MessageDisplay({
  text,
  idleText,
  label,
}: {
  readonly text: string;
  readonly idleText: string;
  readonly label: string;
}) {
  return (
    <section className="message-display" aria-label={label}>
      {text === '' ? <span className="message-display-idle">{idleText}</span> : text}
    </section>
  );
}
