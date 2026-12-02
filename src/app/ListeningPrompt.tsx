import { t, type UiLanguage } from "@/i18n/t";

/**
 * App-wide prompt shown while the browser keeps the microphone context
 * suspended. Passive: it adds no listeners, so the gesture key press is
 * left alone. Implements knock-input R7.3 (task 7.3)
 */
export function ListeningPrompt({
  lang,
  visible,
}: {
  lang: UiLanguage;
  visible: boolean;
}) {
  if (!visible) return null;
  return (
    <p role="status" aria-live="polite" className="app-notice listening-prompt">
      {t(lang, "knock.needsGesture")}
    </p>
  );
}
