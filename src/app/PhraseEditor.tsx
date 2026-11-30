import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t, type UiLanguage } from '@/i18n/t';
import { useAppStore } from './store';

type Field = 'en' | 'ro';

export interface PhraseEditorProps {
  readonly lang: UiLanguage;
  /** Called after Save, Cancel or a confirmed Restore defaults. */
  readonly onClose: () => void;
}

interface FieldError {
  readonly index: number;
  readonly field: Field;
}

const fieldId = (index: number, field: Field) => `phrase-edit-${index}-${field}`;

/**
 * Form to change the English and Romanian text of the 9 phrases, with "Restore defaults"
 * behind a confirmation. Empty fields keep the form open and are named in a message.
 *
 * Implements speak-app R10.10, R10.11, R10.12, R10.13
 */
export function PhraseEditor({ lang, onClose }: PhraseEditorProps) {
  const phrases = useAppStore((s) => s.phrases);
  const setPhrase = useAppStore((s) => s.setPhrase);
  const restorePhrases = useAppStore((s) => s.restorePhrases);

  const [drafts, setDrafts] = useState(() => phrases.map((p) => ({ en: p.en, ro: p.ro })));
  const [errors, setErrors] = useState<readonly FieldError[]>([]);
  const [confirming, setConfirming] = useState(false);
  const firstRef = useRef<HTMLInputElement | null>(null);
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const restoreRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  const fieldLabel = (index: number, field: Field) =>
    `${t(lang, 'phrases.edit.phrase')} ${index + 1} (${t(lang, field === 'en' ? 'settings.lang.en' : 'settings.lang.ro')})`;

  const change = (index: number, field: Field, value: string) => {
    setDrafts((list) => list.map((d, i) => (i === index ? { ...d, [field]: value } : d)));
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found: FieldError[] = [];
    drafts.forEach((d, index) => {
      if (d.en.trim() === '') found.push({ index, field: 'en' });
      if (d.ro.trim() === '') found.push({ index, field: 'ro' });
    });
    setErrors(found);
    const first = found[0];
    if (first) {
      document.getElementById(fieldId(first.index, first.field))?.focus();
      return;
    }
    drafts.forEach((d, index) => setPhrase(index, { en: d.en.trim(), ro: d.ro.trim() }));
    onClose();
  };

  // Native listeners (not JSX handlers) for the Escape and focus-trap patterns.
  const formRef = useRef<HTMLFormElement | null>(null);
  const confirmingRef = useRef(confirming);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    confirmingRef.current = confirming;
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const node = formRef.current;
    if (!node) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmingRef.current) setConfirming(false);
        else onCloseRef.current();
      } else if (event.key === 'Tab' && confirmingRef.current) {
        // Keep focus inside the two-button confirmation.
        event.preventDefault();
        const next =
          document.activeElement === keepRef.current ? restoreRef.current : keepRef.current;
        next?.focus();
      }
    };
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, []);

  const isInvalid = (index: number, field: Field) =>
    errors.some((e) => e.index === index && e.field === field);

  return (
    <form
      className="phrase-editor"
      aria-labelledby="phrase-editor-title"
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
    >
      <h3 id="phrase-editor-title">{t(lang, 'phrases.edit.title')}</h3>

      {errors.length > 0 && (
        <div role="alert" className="phrase-editor-errors">
          <ul>
            {errors.map((e) => (
              <li key={`${e.index}-${e.field}`}>
                {fieldLabel(e.index, e.field)}: {t(lang, 'phrases.edit.empty')}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="phrase-editor-fields">
        {drafts.map((d, index) => (
          <div className="phrase-editor-row" key={index}>
            {(['en', 'ro'] as const).map((field) => (
              <div className="phrase-editor-field" key={field}>
                <label htmlFor={fieldId(index, field)}>{fieldLabel(index, field)}</label>
                <input
                  id={fieldId(index, field)}
                  ref={index === 0 && field === 'en' ? firstRef : undefined}
                  type="text"
                  className="settings-input"
                  lang={field}
                  value={d[field]}
                  aria-invalid={isInvalid(index, field)}
                  onChange={(e) => change(index, field, e.target.value)}
                />
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="phrase-editor-buttons">
        <button type="submit" className="app-button">
          {t(lang, 'phrases.edit.save')}
        </button>
        <button type="button" className="app-button" onClick={onClose}>
          {t(lang, 'phrases.edit.cancel')}
        </button>
        <button type="button" className="app-button" onClick={() => setConfirming(true)}>
          {t(lang, 'phrases.edit.restore')}
        </button>
      </div>

      {confirming && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="phrase-restore-text"
          className="clear-dialog"
        >
          <p id="phrase-restore-text" className="clear-dialog-text">
            {t(lang, 'phrases.restore.confirm')}
          </p>
          <div className="clear-dialog-buttons">
            <button
              type="button"
              className="app-button"
              ref={keepRef}
              onClick={() => setConfirming(false)}
            >
              {t(lang, 'phrases.restore.no')}
            </button>
            <button
              type="button"
              className="app-button"
              ref={restoreRef}
              onClick={() => {
                restorePhrases();
                onClose();
              }}
            >
              {t(lang, 'phrases.restore.yes')}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
