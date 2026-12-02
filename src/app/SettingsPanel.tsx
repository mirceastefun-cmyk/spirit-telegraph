import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { SAMPLE_SENTENCES } from "@/i18n/spoken-answers";
import { t, type MessageKey, type UiLanguage } from "@/i18n/t";
import type { SpeechAdapter } from "@/output/speech";
import type { KnockStatus, MicErrorReason } from "@/sensors/microphone";
import { useRequestCalibration } from "./calibration-context";
import { SPEED_PRESETS, type Settings } from "./storage-adapter";
import { useAppStore } from "./store";
import { useVoices } from "./use-voices";

/** Knock runtime state shown in the panel. Wired to the sensor in knock-input task 7.3. */
export interface KnockPanelState {
  readonly status: KnockStatus;
  readonly reason?: MicErrorReason;
  /** Latest Level, 0..1. */
  readonly level: number;
  /** Current Onset_Threshold, 0..1. */
  readonly threshold: number;
  readonly count: number;
  /** True while the browser needs a gesture before audio can start. */
  readonly needsGesture: boolean;
}

const KNOCK_IDLE: KnockPanelState = {
  status: "off",
  level: 0,
  threshold: 0,
  count: 0,
  needsGesture: false,
};

const KNOCK_ERROR_KEYS = {
  denied: "knock.error.denied",
  "not-found": "knock.error.notFound",
  unsupported: "knock.error.unsupported",
  ended: "knock.error.ended",
} as const satisfies Record<MicErrorReason, MessageKey>;

const KNOCK_STATUS_KEYS = {
  off: "knock.status.off",
  starting: "knock.status.starting",
  listening: "knock.status.listening",
  error: "knock.status.error",
} as const satisfies Record<KnockStatus, MessageKey>;

export interface SettingsPanelProps {
  /** Knock runtime state; omitted until the sensor is wired in. */
  readonly knock?: KnockPanelState;
  readonly speech: SpeechAdapter;
  readonly onClose: () => void;
  /** Opens the Help alarm in test mode (R9.15). */
  readonly onTestAlarm: () => void;
  /** Element that receives focus when the panel closes (the opening button). */
  readonly returnFocusRef: RefObject<HTMLElement | null>;
}

/** Clamps `value` to [min, max]; non-finite input becomes `fallback`. Implements speak-app R7.2, R8.2, R10.9 */
export function clampSetting(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

interface NumberFieldProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** Converts a stored value to the displayed value and back (for ms ↔ seconds). */
  readonly scale?: number;
  readonly onCommit: (stored: number) => void;
}

/** Number input that accepts typing freely and clamps to its range on blur or Enter. */
function NumberField({
  label,
  value,
  min,
  max,
  step,
  scale = 1,
  onCommit,
}: NumberFieldProps) {
  const id = useId();
  const shown = String(value / scale);
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    setText(shown);
  }

  const commit = () => {
    const parsed = Number(text.replace(",", "."));
    const clamped = clampSetting(parsed, min, max, value / scale);
    const stored = Math.round(clamped * scale * 1000) / 1000;
    onCommit(stored);
    setText(String(stored / scale));
  };

  return (
    <div className="settings-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        className="settings-input"
        min={min}
        max={max}
        step={step}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") commit();
        }}
      />
    </div>
  );
}

interface ToggleProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

function Toggle({ label, checked, onChange }: ToggleProps) {
  const id = useId();
  return (
    <div className="settings-field settings-toggle">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

interface SelectFieldProps<V extends string> {
  readonly label: string;
  readonly value: V;
  readonly options: readonly { value: V; label: string }[];
  readonly onChange: (value: V) => void;
}

function SelectField<V extends string>({
  label,
  value,
  options,
  onChange,
}: SelectFieldProps<V>) {
  const id = useId();
  return (
    <div className="settings-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="settings-input"
        value={value}
        onChange={(e) => onChange(e.target.value as V)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const DEFAULT_VOICE = "";

const TYPING_SPEED_MIN = 60;
const TYPING_SPEED_MAX = 600;

type PresetName = keyof typeof SPEED_PRESETS;
const PRESET_NAMES = [
  "fast",
  "normal",
  "slow",
  "verySlow",
] as const satisfies readonly PresetName[];
const PRESET_KEYS = {
  fast: "settings.speedPreset.fast",
  normal: "settings.speedPreset.normal",
  slow: "settings.speedPreset.slow",
  verySlow: "settings.speedPreset.verySlow",
} as const satisfies Record<PresetName, MessageKey>;

/** Replaces `{0}` in `template` with `value`. */
function interpolate(template: string, value: string): string {
  return template.replace("{0}", value);
}

/**
 * Settings panel. Moves focus in on open and back to the opening button on close.
 *
 * Implements speak-app R1.3, R2.4, R2.5, R7.2, R7.3, R7.4, R7.5, R7.6, R10.9, R12.8, R8.2
 */
export function SettingsPanel({
  knock = KNOCK_IDLE,
  speech,
  onClose,
  onTestAlarm,
  returnFocusRef,
}: SettingsPanelProps) {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const resetSettings = useAppStore((s) => s.resetSettings);
  const lang: UiLanguage = settings.uiLanguage;
  const tr = (key: MessageKey) => t(lang, key);

  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const resetRef = useRef<HTMLButtonElement | null>(null);
  const calibrateRef = useRef<HTMLButtonElement | null>(null);
  const requestCalibration = useRequestCalibration();
  const [confirmingReset, setConfirmingReset] = useState(false);

  useEffect(() => {
    headingRef.current?.focus();
    const returnTo = returnFocusRef.current;
    return () => returnTo?.focus();
  }, [returnFocusRef]);

  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirmingReset) keepRef.current?.focus();
    else if (wasConfirming.current) resetRef.current?.focus();
    wasConfirming.current = confirmingReset;
  }, [confirmingReset]);

  const supported = speech.isSupported();
  const { voices, noVoice } = useVoices(speech, settings.speechLanguage);
  const selectedVoice = voices.some((v) => v.voiceURI === settings.voiceURI)
    ? (settings.voiceURI ?? DEFAULT_VOICE)
    : DEFAULT_VOICE;

  const set = (patch: Partial<Settings>) => updateSettings(patch);
  const currentPreset = PRESET_NAMES.find(
    (n) => SPEED_PRESETS[n] === settings.typingSpeedMs,
  );

  const changeSpeechLanguage = (speechLanguage: Settings["speechLanguage"]) => {
    const first = speech.voicesFor(speechLanguage)[0];
    set({ speechLanguage, voiceURI: first ? first.voiceURI : null });
  };

  const testVoice = () => {
    speech.speak(SAMPLE_SENTENCES[settings.speechLanguage], {
      lang: settings.speechLanguage,
      voiceURI: settings.voiceURI,
      rate: settings.rate,
    });
  };

  const cancelReset = () => setConfirmingReset(false);
  const escapeCancels = (e: KeyboardEvent) => {
    if (e.key === "Escape") cancelReset();
  };

  return (
    <section
      aria-label={tr("settings.title")}
      className="app-panel settings-panel"
    >
      <h2 ref={headingRef} tabIndex={-1}>
        {tr("settings.title")}
      </h2>

      <SelectField
        label={tr("settings.theme")}
        value={settings.theme}
        options={[
          { value: "seance", label: tr("settings.theme.seance") },
          { value: "daylight", label: tr("settings.theme.daylight") },
          { value: "auto", label: tr("settings.theme.auto") },
        ]}
        onChange={(theme) => set({ theme })}
      />
      <SelectField
        label={tr("settings.uiLanguage")}
        value={settings.uiLanguage}
        options={[
          { value: "en", label: tr("settings.lang.en") },
          { value: "ro", label: tr("settings.lang.ro") },
        ]}
        onChange={(uiLanguage) => set({ uiLanguage })}
      />

      <SelectField
        label={tr("settings.speechLanguage")}
        value={settings.speechLanguage}
        options={[
          { value: "en", label: tr("settings.lang.en") },
          { value: "ro-RO", label: tr("settings.lang.ro") },
        ]}
        onChange={changeSpeechLanguage}
      />
      <SelectField
        label={tr("settings.voice")}
        value={selectedVoice}
        options={[
          { value: DEFAULT_VOICE, label: tr("settings.voice.default") },
          ...voices.map((v) => ({
            value: v.voiceURI,
            label: `${v.name} (${v.lang})`,
          })),
        ]}
        onChange={(uri) =>
          set({ voiceURI: uri === DEFAULT_VOICE ? null : uri })
        }
      />
      <NumberField
        label={tr("settings.rate")}
        value={settings.rate}
        min={0.5}
        max={2}
        step={0.1}
        onCommit={(rate) => set({ rate })}
      />
      <button
        type="button"
        className="app-button"
        onClick={testVoice}
        disabled={!supported}
      >
        {tr("settings.testVoice")}
      </button>
      {noVoice && (
        <p role="status" className="app-notice">
          {tr("notice.voice")}
        </p>
      )}
      {!supported && (
        <p role="status" className="app-notice">
          {tr("notice.noSpeech")}
        </p>
      )}

      <div className="settings-field settings-speed">
        <NumberField
          label={tr("settings.typingSpeed")}
          value={settings.typingSpeedMs}
          min={TYPING_SPEED_MIN}
          max={TYPING_SPEED_MAX}
          step={1}
          onCommit={(ms) => set({ typingSpeedMs: Math.round(ms) })}
        />
        <p className="settings-speed-current" role="status">
          <span>{settings.typingSpeedMs} ms</span>
          {currentPreset && (
            <>
              {" "}
              <span>
                {interpolate(
                  tr("settings.speedPreset.current"),
                  tr(PRESET_KEYS[currentPreset]),
                )}
              </span>
            </>
          )}
        </p>
        <button
          type="button"
          className="app-button"
          ref={calibrateRef}
          onClick={() => requestCalibration(calibrateRef.current)}
        >
          {tr("calibration.open")}
        </button>
        <div className="settings-confirm">
          {PRESET_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              className="app-button"
              aria-pressed={name === currentPreset}
              onClick={() => set({ typingSpeedMs: SPEED_PRESETS[name] })}
            >
              {tr(PRESET_KEYS[name])}
            </button>
          ))}
        </div>
      </div>
      <NumberField
        label={tr("settings.longHold")}
        value={settings.longHoldMs}
        min={1500}
        max={10000}
        step={100}
        onCommit={(longHoldMs) => set({ longHoldMs })}
      />
      <NumberField
        label={tr("settings.settle")}
        value={settings.settleMs}
        min={500}
        max={10000}
        step={100}
        onCommit={(settleMs) => set({ settleMs })}
      />
      <NumberField
        label={tr("settings.scanInterval")}
        value={settings.scanIntervalMs}
        min={0.5}
        max={10}
        step={0.5}
        scale={1000}
        onCommit={(scanIntervalMs) => set({ scanIntervalMs })}
      />

      <Toggle
        label={tr("settings.sounder")}
        checked={settings.sounderOn}
        onChange={(sounderOn) => set({ sounderOn })}
      />
      <Toggle
        label={tr("settings.vibration")}
        checked={settings.vibrationOn}
        onChange={(vibrationOn) => set({ vibrationOn })}
      />
      <div className="settings-field">
        <label htmlFor="settings-alarm-volume">
          {tr("settings.alarmVolume")}
        </label>
        <input
          id="settings-alarm-volume"
          type="range"
          className="settings-input"
          min={0}
          max={1}
          step={0.05}
          value={settings.alarmVolume}
          aria-valuetext={`${Math.round(settings.alarmVolume * 100)}%`}
          onChange={(e) =>
            set({
              alarmVolume: clampSetting(
                Number(e.target.value),
                0,
                1,
                settings.alarmVolume,
              ),
            })
          }
        />
      </div>
      <button type="button" className="app-button" onClick={onTestAlarm}>
        {tr("settings.testAlarm")}
      </button>
      <Toggle
        label={tr("settings.twoSwitch")}
        checked={settings.twoSwitchMode}
        onChange={(twoSwitchMode) => set({ twoSwitchMode })}
      />
      <Toggle
        label={tr("settings.largeText")}
        checked={settings.largeText}
        onChange={(largeText) => set({ largeText })}
      />

      <fieldset className="settings-knock" aria-label={tr("knock.toggle")}>
        <Toggle
          label={tr("knock.toggle")}
          checked={settings.knockEnabled}
          onChange={(knockEnabled) => set({ knockEnabled })}
        />
        <Toggle
          label={tr("knock.tapSpelling")}
          checked={settings.tapSpellingEnabled}
          onChange={(tapSpellingEnabled) => set({ tapSpellingEnabled })}
        />
        <p className="settings-knock-privacy">{tr("knock.privacy")}</p>
        <SelectField
          label={tr("knock.sensitivity")}
          value={settings.knockSensitivity}
          options={[
            { value: "low", label: tr("knock.sensitivity.low") },
            { value: "medium", label: tr("knock.sensitivity.medium") },
            { value: "high", label: tr("knock.sensitivity.high") },
          ]}
          onChange={(knockSensitivity) => set({ knockSensitivity })}
        />
        <div aria-live="polite" className="settings-knock-status">
          <p className="settings-knock-message">
            {tr(KNOCK_STATUS_KEYS[settings.knockEnabled ? knock.status : "off"])}
          </p>
          {settings.knockEnabled &&
            knock.status === "error" &&
            knock.reason && (
              <p className="app-notice settings-knock-message">
                {tr(KNOCK_ERROR_KEYS[knock.reason])}
              </p>
            )}
          {settings.knockEnabled && knock.needsGesture && (
            <p className="app-notice settings-knock-message">
              {tr("knock.needsGesture")}
            </p>
          )}
        </div>
        {settings.knockEnabled && (
          <>
            <div className="settings-field">
              <label htmlFor="settings-knock-meter">
                {tr("knock.meter.label")}
              </label>
              <meter
                id="settings-knock-meter"
                className="settings-knock-meter"
                min={0}
                max={1}
                value={clampSetting(knock.level, 0, 1, 0)}
              />
              <p>
                {tr("knock.meter.value")
                  .replace("{0}", knock.level.toFixed(2))
                  .replace("{1}", knock.threshold.toFixed(2))}
              </p>
            </div>
            <p className="settings-knock-counter">
              {interpolate(tr("knock.counter"), String(knock.count))}
            </p>
          </>
        )}
      </fieldset>

      {confirmingReset ? (
        <div
          role="group"
          aria-label={tr("settings.reset")}
          className="settings-confirm"
        >
          <p>{tr("settings.reset.confirm")}</p>
          <button
            type="button"
            className="app-button"
            onKeyDown={escapeCancels}
            onClick={() => {
              resetSettings();
              setConfirmingReset(false);
            }}
          >
            {tr("settings.reset.yes")}
          </button>
          <button
            type="button"
            className="app-button"
            ref={keepRef}
            onKeyDown={escapeCancels}
            onClick={cancelReset}
          >
            {tr("settings.reset.no")}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="app-button"
          ref={resetRef}
          onClick={() => setConfirmingReset(true)}
        >
          {tr("settings.reset")}
        </button>
      )}

      <div className="settings-close">
        <button type="button" className="app-button" onClick={onClose}>
          {tr("settings.close")}
        </button>
      </div>
    </section>
  );
}
