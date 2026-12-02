import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { t, type MessageKey } from "@/i18n/t";
import { createAlarm } from "@/output/alarm";
import {
  createBrowserSpeechAdapter,
  type SpeechAdapter,
} from "@/output/speech";
import { createSounder } from "@/output/sounder";
import { createVibration } from "@/output/vibration";
import { applyTheme } from "@/ui/theme/apply-theme";
import { TelegraphKey, useFocusTelegraphKey } from "@/ui/TelegraphKey";
import { createAnswerBus } from "./answer-bus";
import { HelpAlarm } from "./HelpAlarm";
import { PhraseBoard } from "./PhraseBoard";
import { Scanner } from "./scanner";
import { YesNoScreen } from "./YesNoScreen";
import { SettingsPanel } from "./SettingsPanel";
import { SpellScreen } from "./SpellScreen";
import { createSpellBus } from "./spell-bus";
import { useAppStore } from "./store";
import { useSignalInput } from "./use-signal-input";
import "./app.css";

type ScreenId = "spell" | "yesno" | "phrases";

const SCREENS: readonly {
  id: ScreenId;
  label: MessageKey;
  title: MessageKey;
  body: MessageKey;
}[] = [
  {
    id: "spell",
    label: "tabs.spell",
    title: "screen.spell.title",
    body: "screen.spell.placeholder",
  },
  {
    id: "yesno",
    label: "tabs.yesno",
    title: "screen.yesno.title",
    body: "screen.yesno.placeholder",
  },
  {
    id: "phrases",
    label: "tabs.phrases",
    title: "screen.phrases.title",
    body: "screen.phrases.placeholder",
  },
];

function usePrefersContrastMore(): boolean {
  const query = "(prefers-contrast: more)";
  const [more, setMore] = useState(
    () => window.matchMedia?.(query).matches ?? false,
  );
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return;
    const onChange = () => setMore(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return more;
}

/** App shell: Tab_Bar, placeholder Screens, UI language, theme. Implements speak-app R2.1, R2.2, R2.3, R2.6, R2.7, R2.8, R12.5 */
export default function App({ speech }: { speech?: SpeechAdapter } = {}) {
  const speechAdapter = useMemo(
    () => speech ?? createBrowserSpeechAdapter(),
    [speech],
  );
  const settingsButtonRef = useRef<HTMLButtonElement | null>(null);
  const lang = useAppStore((s) => s.settings.uiLanguage);
  const theme = useAppStore((s) => s.settings.theme);
  const largeText = useAppStore((s) => s.settings.largeText);
  const degraded = useAppStore((s) => s.persistenceDegraded);
  const contrastMore = usePrefersContrastMore();

  const [active, setActive] = useState<ScreenId>("spell");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const telegraphKeyRef = useRef<HTMLButtonElement | null>(null);

  const alarm = useMemo(() => createAlarm(), []);
  const vibration = useMemo(() => createVibration(), []);
  const [help, setHelp] = useState<{ test: boolean } | null>(null);
  /** Opens the Help alarm; ignored while it is already open. Also used for the Composer `help-requested` event. */
  const openHelp = useCallback(
    (test = false) => setHelp((h) => h ?? { test }),
    [],
  );
  const closeHelp = useCallback(() => setHelp(null), []);

  const spellBus = useMemo(() => createSpellBus(), []);
  const answerBus = useMemo(() => createAnswerBus(), []);
  const sounder = useMemo(() => createSounder(), []);
  /** Composer `help-requested` opens the Help alarm (R6.11). */
  const onHelpRequested = useCallback(() => openHelp(false), [openHelp]);

  const [editingPhrases, setEditingPhrases] = useState(false);
  const scanIntervalMs = useAppStore((s) => s.settings.scanIntervalMs);
  const phraseCount = useAppStore((s) => s.phrases.length);
  const [scanner] = useState(() => {
    const state = useAppStore.getState();
    return new Scanner({
      count: state.phrases.length,
      intervalMs: state.settings.scanIntervalMs,
    });
  });
  const blocked =
    settingsOpen || help !== null || (active === "phrases" && editingPhrases);

  useEffect(() => {
    scanner.setIntervalMs(scanIntervalMs);
  }, [scanner, scanIntervalMs]);
  useEffect(() => {
    scanner.setCount(phraseCount);
  }, [scanner, phraseCount]);
  useEffect(() => {
    scanner.setBlocked(blocked);
  }, [scanner, blocked]);

  useSignalInput({
    screen: active,
    blocked,
    scanner,
    keyRef: telegraphKeyRef,
    onLongHold: () => openHelp(false),
    onMorseTokens: spellBus.emitTokens,
    onSignal: spellBus.emitSignal,
    onAnswer: answerBus.emitAnswer,
  });
  useFocusTelegraphKey(telegraphKeyRef, active);

  useEffect(() => {
    applyTheme(document.documentElement, theme, contrastMore, largeText);
  }, [theme, contrastMore, largeText]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const onTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = (index + step + SCREENS.length) % SCREENS.length;
    tabRefs.current[next]?.focus();
  };

  const current = SCREENS.find((s) => s.id === active) ?? SCREENS[0];

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>{t(lang, "app.title")}</h1>
        <p>{t(lang, "app.tagline")}</p>
      </header>

      {degraded && (
        <p role="status" className="app-notice">
          {t(lang, "notice.persistence")}
        </p>
      )}

      <nav className="tab-bar-row">
        <div
          role="tablist"
          aria-label={t(lang, "tabs.label")}
          className="tab-bar"
        >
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
              onClick={() => {
                setActive(screen.id);
                setEditingPhrases(false);
              }}
              onKeyDown={(e) => onTabKeyDown(e, i)}
            >
              {t(lang, screen.label)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="app-button"
          ref={settingsButtonRef}
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((o) => !o)}
        >
          {t(lang, "settings.open")}
        </button>
      </nav>

      {settingsOpen && (
        <SettingsPanel
          speech={speechAdapter}
          returnFocusRef={settingsButtonRef}
          onClose={() => setSettingsOpen(false)}
          onTestAlarm={() => openHelp(true)}
        />
      )}

      {help && (
        <HelpAlarm
          test={help.test}
          speech={speechAdapter}
          alarm={alarm}
          vibration={vibration}
          onClose={closeHelp}
          fallbackFocusRef={telegraphKeyRef}
        />
      )}

      <main>
        <section
          role="tabpanel"
          id={`panel-${current?.id}`}
          aria-labelledby={`tab-${current?.id}`}
          className="app-panel"
        >
          <h2>{current ? t(lang, current.title) : ""}</h2>
          {active === "spell" ? (
            <SpellScreen
              bus={spellBus}
              speech={speechAdapter}
              sounder={sounder}
              vibration={vibration}
              onHelpRequested={onHelpRequested}
              keyRef={telegraphKeyRef}
            />
          ) : active === "yesno" ? (
            <YesNoScreen
              bus={answerBus}
              speech={speechAdapter}
              keyRef={telegraphKeyRef}
            />
          ) : (
            <PhraseBoard
              scanner={scanner}
              speech={speechAdapter}
              editing={editingPhrases}
              onEditingChange={setEditingPhrases}
            />
          )}
          <TelegraphKey keyRef={telegraphKeyRef} label={t(lang, "key.label")} />
        </section>
      </main>
    </div>
  );
}
