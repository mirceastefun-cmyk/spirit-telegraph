/**
 * App store: settings, phrases, draft, personal vocabulary and message history.
 * Loads from the storage adapter at start and writes changed slices back.
 * Implements speak-app R12.1, R12.2, R12.3, R12.4, R12.8, R10.1, R10.11, R10.13, R11.17
 */
import { create } from 'zustand';
import type { VocabEntry } from '@/core/prediction/suggestion-engine';
import {
  createStorageAdapter,
  DEFAULT_PHRASES,
  DEFAULT_SETTINGS,
  type HistoryEntry,
  type Phrase,
  type Settings,
  type StorageAdapter,
} from './storage-adapter';

export const HISTORY_CAP = 50;

export interface AppState {
  settings: Settings;
  phrases: Phrase[];
  draft: string;
  personalVocabulary: VocabEntry[];
  messageHistory: HistoryEntry[];
  /** True when storage failed and changes will not be saved (R12.5). */
  persistenceDegraded: boolean;

  updateSettings(patch: Partial<Settings>): void;
  /** Restores default settings, keeping phrases, draft and history (R12.8). */
  resetSettings(): void;
  /** Replaces the phrase at `index`; out-of-range indexes are ignored (R10.11). */
  setPhrase(index: number, phrase: Phrase): void;
  /** Restores the nine default phrases (R10.13). */
  restorePhrases(): void;
  setDraft(draft: string): void;
  /** Adds one use of `word` to the personal vocabulary (R11.17). */
  recordWord(word: string): void;
  /** Appends a message, dropping the oldest beyond 50 (R12.4). */
  addMessage(text: string, atMs: number): void;
}

/** Creates a store bound to the given adapter. Implements speak-app R12.1, R12.2 */
export function createAppStore(adapter: StorageAdapter = createStorageAdapter()) {
  const store = create<AppState>()((set) => ({
    settings: adapter.loadSettings(),
    phrases: adapter.loadPhrases(),
    draft: adapter.loadDraft(),
    personalVocabulary: adapter.loadPersonalVocabulary(),
    messageHistory: adapter.loadMessageHistory().slice(-HISTORY_CAP),
    persistenceDegraded: adapter.isDegraded(),

    updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
    resetSettings: () => set({ settings: { ...DEFAULT_SETTINGS } }),
    setPhrase: (index, phrase) =>
      set((s) => {
        if (!Number.isInteger(index) || index < 0 || index >= s.phrases.length) return s;
        const phrases = s.phrases.slice();
        phrases[index] = { en: phrase.en, ro: phrase.ro };
        return { phrases };
      }),
    restorePhrases: () => set({ phrases: DEFAULT_PHRASES.map((p) => ({ ...p })) }),
    setDraft: (draft) => set({ draft }),
    recordWord: (word) =>
      set((s) => {
        const w = word.trim().toLowerCase();
        if (w === '') return s;
        const found = s.personalVocabulary.some((e) => e.word === w);
        const personalVocabulary = found
          ? s.personalVocabulary.map((e) => (e.word === w ? { ...e, useCount: e.useCount + 1 } : e))
          : [...s.personalVocabulary, { word: w, useCount: 1 }];
        return { personalVocabulary };
      }),
    addMessage: (text, atMs) =>
      set((s) => ({ messageHistory: [...s.messageHistory, { text, atMs }].slice(-HISTORY_CAP) })),
  }));

  store.subscribe((state, prev) => {
    if (state.settings !== prev.settings) adapter.saveSettings(state.settings);
    if (state.phrases !== prev.phrases) adapter.savePhrases(state.phrases);
    if (state.draft !== prev.draft) adapter.saveDraft(state.draft);
    if (state.personalVocabulary !== prev.personalVocabulary) {
      adapter.savePersonalVocabulary(state.personalVocabulary);
    }
    if (state.messageHistory !== prev.messageHistory) {
      adapter.saveMessageHistory(state.messageHistory);
    }
    const degraded = adapter.isDegraded();
    if (degraded !== state.persistenceDegraded) store.setState({ persistenceDegraded: degraded });
  });

  return store;
}

/** The app-wide store, backed by localStorage. */
export const useAppStore = createAppStore();
