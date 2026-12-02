/**
 * localStorage adapter with per-key shape guards, defaults and a degraded flag.
 * Implements speak-app R12.1, R12.2, R12.5, R12.6, R12.7
 */
import type { VocabEntry } from '@/core/prediction/suggestion-engine';

export const STORAGE_PREFIX = 'spirit-telegraph.';

/**
 * Knock sensitivity. Defined locally until src/core/knock/knock-detector.ts exists;
 * then replace with `import type { Sensitivity } from '@/core/knock/knock-detector'`.
 */
export type KnockSensitivity = 'low' | 'medium' | 'high';

export interface Settings {
  theme: 'seance' | 'daylight' | 'auto';
  uiLanguage: 'en' | 'ro';
  speechLanguage: 'en' | 'ro-RO';
  voiceURI: string | null;
  rate: number;
  longHoldMs: number;
  settleMs: number;
  typingSpeedMs: number;
  scanIntervalMs: number;
  sounderOn: boolean;
  vibrationOn: boolean;
  alarmVolume: number;
  twoSwitchMode: boolean;
  largeText: boolean;
  /** Implements knock-input R1.2 */
  knockEnabled: boolean;
  /** Implements knock-input R4.2 */
  knockSensitivity: KnockSensitivity;
  /** Implements knock-input R13.8 */
  tapSpellingEnabled: boolean;
}

export interface Phrase {
  en: string;
  ro: string;
}

export interface HistoryEntry {
  text: string;
  atMs: number;
}

/** Minimal subset of the Web Storage API used by the adapter. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  theme: 'seance',
  uiLanguage: 'en',
  speechLanguage: 'en',
  voiceURI: null,
  rate: 1,
  longHoldMs: 3000,
  settleMs: 1500,
  typingSpeedMs: 150,
  scanIntervalMs: 2000,
  sounderOn: true,
  vibrationOn: true,
  alarmVolume: 0.7,
  twoSwitchMode: false,
  largeText: false,
  knockEnabled: false,
  knockSensitivity: 'medium',
  tapSpellingEnabled: false,
};

export const DEFAULT_PHRASES: readonly Phrase[] = [
  { en: "I'm in pain", ro: 'Mă doare' },
  { en: 'Water, please', ro: 'Apă, vă rog' },
  { en: 'Thank you', ro: 'Mulțumesc' },
  { en: 'I love you', ro: 'Te iubesc' },
  { en: 'I am cold', ro: 'Mi-e frig' },
  { en: 'I am hot', ro: 'Mi-e cald' },
  { en: 'I am tired', ro: 'Sunt obosit' },
  { en: 'Please call the nurse', ro: 'Vă rog, chemați asistenta' },
  { en: 'I need the bathroom', ro: 'Am nevoie la toaletă' },
];

export const PHRASE_COUNT = 9;

/** Named typing-speed presets in ms per Morse unit. Implements speak-fixes R1.4 */
export const SPEED_PRESETS = {
  fast: 100,
  normal: 150,
  slow: 250,
  verySlow: 400,
} as const satisfies Record<string, number>;

type Key = 'settings' | 'phrases' | 'draft' | 'personalVocabulary' | 'messageHistory';

const RANGES = {
  rate: [0.5, 2],
  longHoldMs: [1500, 10000],
  settleMs: [500, 10000],
  typingSpeedMs: [60, 600],
  scanIntervalMs: [500, 10000],
  alarmVolume: [0, 1],
} as const;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/**
 * Builds a valid Settings from unknown data, clamping numbers to their ranges.
 * Returns null when the value is not an object.
 * Implements speak-app R12.6
 */
export function sanitiseSettings(raw: unknown): Settings | null {
  if (!isRecord(raw)) return null;
  const d = DEFAULT_SETTINGS;
  const range = (k: keyof typeof RANGES): number =>
    clampNumber(raw[k], RANGES[k][0], RANGES[k][1], d[k]);
  return {
    theme: pick(raw.theme, ['seance', 'daylight', 'auto'], d.theme),
    uiLanguage: pick(raw.uiLanguage, ['en', 'ro'], d.uiLanguage),
    speechLanguage: pick(raw.speechLanguage, ['en', 'ro-RO'], d.speechLanguage),
    voiceURI: typeof raw.voiceURI === 'string' ? raw.voiceURI : null,
    rate: range('rate'),
    longHoldMs: range('longHoldMs'),
    settleMs: range('settleMs'),
    typingSpeedMs: Math.round(range('typingSpeedMs')),
    scanIntervalMs: range('scanIntervalMs'),
    sounderOn: bool(raw.sounderOn, d.sounderOn),
    vibrationOn: bool(raw.vibrationOn, d.vibrationOn),
    alarmVolume: range('alarmVolume'),
    twoSwitchMode: bool(raw.twoSwitchMode, d.twoSwitchMode),
    largeText: bool(raw.largeText, d.largeText),
    knockEnabled: bool(raw.knockEnabled, d.knockEnabled),
    knockSensitivity: pick(raw.knockSensitivity, ['low', 'medium', 'high'], d.knockSensitivity),
    tapSpellingEnabled: bool(raw.tapSpellingEnabled, d.tapSpellingEnabled),
  };
}

function isPhrases(v: unknown): v is Phrase[] {
  return (
    Array.isArray(v) &&
    v.length === PHRASE_COUNT &&
    v.every((p) => isRecord(p) && typeof p.en === 'string' && typeof p.ro === 'string')
  );
}

function isVocab(v: unknown): v is VocabEntry[] {
  return (
    Array.isArray(v) &&
    v.every(
      (e) =>
        isRecord(e) &&
        typeof e.word === 'string' &&
        typeof e.useCount === 'number' &&
        Number.isFinite(e.useCount) &&
        e.useCount >= 0,
    )
  );
}

function isHistory(v: unknown): v is HistoryEntry[] {
  return (
    Array.isArray(v) &&
    v.every(
      (e) =>
        isRecord(e) &&
        typeof e.text === 'string' &&
        typeof e.atMs === 'number' &&
        Number.isFinite(e.atMs),
    )
  );
}

export interface StorageAdapter {
  loadSettings(): Settings;
  saveSettings(value: Settings): void;
  loadPhrases(): Phrase[];
  savePhrases(value: readonly Phrase[]): void;
  loadDraft(): string;
  saveDraft(value: string): void;
  loadPersonalVocabulary(): VocabEntry[];
  savePersonalVocabulary(value: readonly VocabEntry[]): void;
  loadMessageHistory(): HistoryEntry[];
  saveMessageHistory(value: readonly HistoryEntry[]): void;
  /** True once any read or write has thrown (R12.5). */
  isDegraded(): boolean;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Creates the adapter. Pass a fake storage in tests; defaults to localStorage.
 * Implements speak-app R12.1, R12.2, R12.5, R12.6
 */
export function createStorageAdapter(storage?: StorageLike | null): StorageAdapter {
  const store = storage === undefined ? defaultStorage() : storage;
  let degraded = store === null;

  function read<T>(key: Key, parse: (raw: unknown) => T | null, fallback: () => T): T {
    if (store === null) return fallback();
    let text: string | null;
    try {
      text = store.getItem(STORAGE_PREFIX + key);
    } catch {
      degraded = true;
      return fallback();
    }
    if (text === null) return fallback();
    try {
      return parse(JSON.parse(text) as unknown) ?? fallback();
    } catch {
      return fallback();
    }
  }

  function write(key: Key, value: unknown): void {
    if (store === null) return;
    try {
      store.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    } catch {
      degraded = true;
    }
  }

  return {
    loadSettings: () => read('settings', sanitiseSettings, () => ({ ...DEFAULT_SETTINGS })),
    saveSettings: (v) => write('settings', v),
    loadPhrases: () =>
      read('phrases', (r) => (isPhrases(r) ? r.map((p) => ({ en: p.en, ro: p.ro })) : null), () =>
        DEFAULT_PHRASES.map((p) => ({ ...p })),
      ),
    savePhrases: (v) => write('phrases', v),
    loadDraft: () => read('draft', (r) => (typeof r === 'string' ? r : null), () => ''),
    saveDraft: (v) => write('draft', v),
    loadPersonalVocabulary: () =>
      read('personalVocabulary', (r) => (isVocab(r) ? r : null), () => []),
    savePersonalVocabulary: (v) => write('personalVocabulary', v),
    loadMessageHistory: () => read('messageHistory', (r) => (isHistory(r) ? r : null), () => []),
    saveMessageHistory: (v) => write('messageHistory', v),
    isDegraded: () => degraded,
  };
}
