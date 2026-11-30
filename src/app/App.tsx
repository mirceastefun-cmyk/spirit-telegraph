import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t, type MessageKey } from '@/i18n/t';
import { applyTheme } from '@/ui/theme/apply-theme';
import { useAppStore } from './store';
import './app.css';

type ScreenId = 'spell' | 'yesno' | 'phrases';

const SCREENS: readonly { id: ScreenId; label: MessageKey; title: MessageKey; body: MessageKey }[] = [
  { id: 'spell', label: 'tabs.spell', title: 'screen.spell.title', body: 'screen.spell.placeholder' },
  { id: 'yesno', label: 'tabs.yesno', title: 'screen.yesno.title', body: 'screen.yesno.placeholder' },
  {
    id: 'phrases',
    label: 'tabs.phrases',
    title: 'screen.phrases.title',
    body: 'screen.phrases.placeholder',
  },
];

function usePrefersContrastMore(): boolean {
  const query = '(prefers-contrast: more)';
  const [more, setMore] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return;
    const onChange = () => setMore(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return more;
}

/** App shell: Tab_Bar, placeholder Screens, UI language, theme. Implements speak-app R2.1, R2.2, R2.3, R2.6, R2.7, R2.8, R12.5 */
export default function App() {
  const lang = useAppStore((s) => s.settings.uiLanguage);
  const theme = useAppStore((s) => s.settings.theme);
  const largeText = useAppStore((s) => s.settings.largeText);
  const degraded = useAppStore((s) => s.persistenceDegraded);
  const contrastMore = usePrefersContrastMore();

  const [active, setActive] = useState<ScreenId>('spell');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    applyTheme(document.documentElement, theme, contrastMore, largeText);
  }, [theme, contrastMore, largeText]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = (index + step + SCREENS.length) % SCREENS.length;
    tabRefs.current[next]?.focus();
  };

  const current = SCREENS.find((s) => s.id === active) ?? SCREENS[0];

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>{t(lang, 'app.title')}</h1>
        <p>{t(lang, 'app.tagline')}</p>
      </header>

      {degraded && (
        <p role="status" className="app-notice">
          {t(lang, 'notice.persistence')}
        </p>
      )}

      <nav className="tab-bar-row">
        <div role="tablist" aria-label={t(lang, 'tabs.label')} className="tab-bar">
          {SCREENS.map((screen, i) => (
            <button
              key={screen.id}
              type="button"
              role="tab"
              id={`tab-${screen.id}`}
              aria-selected={active === screen.id}
              aria-controls={`panel-${screen.id}`}
              tabIndex={active === screen.id ? 0 : -1}
              className="app-button"
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              onClick={() => setActive(screen.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
            >
              {t(lang, screen.label)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="app-button"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((o) => !o)}
        >
          {t(lang, 'settings.open')}
        </button>
      </nav>

      {settingsOpen && (
        <section aria-label={t(lang, 'settings.title')} className="app-panel">
          <h2>{t(lang, 'settings.title')}</h2>
          <p>{t(lang, 'settings.placeholder')}</p>
          <button type="button" className="app-button" onClick={() => setSettingsOpen(false)}>
            {t(lang, 'settings.close')}
          </button>
        </section>
      )}

      <main>
        <section
          role="tabpanel"
          id={`panel-${current?.id}`}
          aria-labelledby={`tab-${current?.id}`}
          className="app-panel"
        >
          <h2>{current ? t(lang, current.title) : ''}</h2>
          <p>{current ? t(lang, current.body) : ''}</p>
        </section>
      </main>
    </div>
  );
}
