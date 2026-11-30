import { useEffect, useRef } from 'react';
import { t } from '@/i18n/t';
import type { UiLanguage } from '@/i18n/t';

export interface ClearDialogProps {
  readonly lang: UiLanguage;
  readonly text: string;
  readonly onClear: () => void;
  readonly onKeep: () => void;
}

/**
 * Confirmation dialog for CLEAR. Initial focus is on "Keep"; Escape keeps.
 *
 * Implements speak-app R6.5, R6.6, R6.7, R6.8
 */
export function ClearDialog({ lang, text, onClear, onKeep }: ClearDialogProps) {
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const clearRef = useRef<HTMLButtonElement | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onKeepRef = useRef(onKeep);
  useEffect(() => {
    onKeepRef.current = onKeep;
  });

  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  // Native listener (not a JSX handler) for the standard modal Escape/Tab pattern.
  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onKeepRef.current();
      } else if (event.key === 'Tab') {
        // Keep focus inside the two-button dialog.
        event.preventDefault();
        const next =
          document.activeElement === keepRef.current ? clearRef.current : keepRef.current;
        next?.focus();
      }
    };
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="clear-dialog-title"
      aria-describedby="clear-dialog-text"
      className="clear-dialog"
      ref={dialogRef}
    >
      <h3 id="clear-dialog-title">{t(lang, 'clear.title')}</h3>
      <p id="clear-dialog-text" className="clear-dialog-text">
        {text}
      </p>
      <div className="clear-dialog-buttons">
        <button type="button" className="app-button" ref={keepRef} onClick={onKeep}>
          {t(lang, 'clear.keep')}
        </button>
        <button type="button" className="app-button" ref={clearRef} onClick={onClear}>
          {t(lang, 'clear.clear')}
        </button>
      </div>
    </div>
  );
}
