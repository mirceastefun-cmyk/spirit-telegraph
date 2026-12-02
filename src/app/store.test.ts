import { describe, expect, it } from 'vitest';
import { createAppStore, HISTORY_CAP } from './store';
import {
  createStorageAdapter,
  DEFAULT_PHRASES,
  DEFAULT_SETTINGS,
  STORAGE_PREFIX,
  type StorageLike,
} from './storage-adapter';

function fakeStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

function make(storage = fakeStorage()) {
  return { storage, store: createAppStore(createStorageAdapter(storage)) };
}

describe('app store', () => {
  it('starts with defaults and nine phrases', () => {
    const { store } = make();
    const s = store.getState();
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(s.phrases).toHaveLength(9);
    expect(s.phrases).toEqual(DEFAULT_PHRASES);
    expect(s.draft).toBe('');
    expect(s.persistenceDegraded).toBe(false);
  });

  it('loads saved slices at start', () => {
    const storage = fakeStorage({
      [`${STORAGE_PREFIX}draft`]: JSON.stringify('HELLO'),
      [`${STORAGE_PREFIX}settings`]: JSON.stringify({
        ...DEFAULT_SETTINGS,
        rate: 1.5,
      }),
      [`${STORAGE_PREFIX}personalVocabulary`]: JSON.stringify([{ word: 'tea', useCount: 2 }]),
      [`${STORAGE_PREFIX}messageHistory`]: JSON.stringify([{ text: 'hi', atMs: 1 }]),
    });
    const s = make(storage).store.getState();
    expect(s.draft).toBe('HELLO');
    expect(s.settings.rate).toBe(1.5);
    expect(s.personalVocabulary).toEqual([{ word: 'tea', useCount: 2 }]);
    expect(s.messageHistory).toEqual([{ text: 'hi', atMs: 1 }]);
  });

  it('writes changed slices back and survives a restart', () => {
    const { storage, store } = make();
    store.getState().setDraft('WATER');
    store.getState().updateSettings({ largeText: true });
    store.getState().setPhrase(0, { en: 'Hello', ro: 'Salut' });
    expect(storage.data[`${STORAGE_PREFIX}draft`]).toBe(JSON.stringify('WATER'));
    const again = createAppStore(createStorageAdapter(storage)).getState();
    expect(again.draft).toBe('WATER');
    expect(again.settings.largeText).toBe(true);
    expect(again.phrases[0]).toEqual({ en: 'Hello', ro: 'Salut' });
  });

  it('drops the oldest message when the 51st is added', () => {
    const { storage, store } = make();
    for (let i = 0; i < HISTORY_CAP + 1; i++) store.getState().addMessage(`m${i}`, i);
    const h = store.getState().messageHistory;
    expect(h).toHaveLength(50);
    expect(h[0]?.text).toBe('m1');
    expect(h[49]?.text).toBe('m50');
    expect(JSON.parse(storage.data[`${STORAGE_PREFIX}messageHistory`] ?? '[]')).toHaveLength(50);
  });

  it('increments the vocabulary use count', () => {
    const { store } = make();
    store.getState().recordWord('Water');
    store.getState().recordWord('water');
    store.getState().recordWord('tea');
    store.getState().recordWord('  ');
    expect(store.getState().personalVocabulary).toEqual([
      { word: 'water', useCount: 2 },
      { word: 'tea', useCount: 1 },
    ]);
  });

  it('resetSettings keeps phrases, draft and history', () => {
    const { store } = make();
    const a = store.getState();
    a.updateSettings({ rate: 2, theme: 'daylight' });
    a.setPhrase(1, { en: 'Tea', ro: 'Ceai' });
    a.setDraft('KEEP');
    a.addMessage('said', 5);
    store.getState().resetSettings();
    const s = store.getState();
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(s.phrases[1]).toEqual({ en: 'Tea', ro: 'Ceai' });
    expect(s.draft).toBe('KEEP');
    expect(s.messageHistory).toEqual([{ text: 'said', atMs: 5 }]);
  });

  it('knock settings default to off and medium (knock-input R1.7, R4.5)', () => {
    const { settings } = make().store.getState();
    expect(settings.knockEnabled).toBe(false);
    expect(settings.knockSensitivity).toBe('medium');
  });

  it('tap spelling defaults to off and persists when changed (knock-input R13.8)', () => {
    const { storage, store } = make();
    expect(store.getState().settings.tapSpellingEnabled).toBe(false);
    store.getState().updateSettings({ tapSpellingEnabled: true });
    expect(store.getState().settings.tapSpellingEnabled).toBe(true);
    const again = createAppStore(createStorageAdapter(storage)).getState();
    expect(again.settings.tapSpellingEnabled).toBe(true);
  });

  it('updateSettings changes and persists knock settings (knock-input R1.2, R4.2)', () => {
    const { storage, store } = make();
    store.getState().updateSettings({ knockEnabled: true, knockSensitivity: 'low' });
    expect(store.getState().settings.knockEnabled).toBe(true);
    expect(store.getState().settings.knockSensitivity).toBe('low');
    const again = createAppStore(createStorageAdapter(storage)).getState();
    expect(again.settings.knockEnabled).toBe(true);
    expect(again.settings.knockSensitivity).toBe('low');
  });

  it('invalid saved knock values load as defaults (knock-input R1.8, R4.6)', () => {
    const storage = fakeStorage({
      [`${STORAGE_PREFIX}settings`]: JSON.stringify({
        knockEnabled: 'on',
        knockSensitivity: 'max',
      }),
    });
    const { settings } = createAppStore(createStorageAdapter(storage)).getState();
    expect(settings.knockEnabled).toBe(false);
    expect(settings.knockSensitivity).toBe('medium');
  });

  it('restorePhrases brings back the defaults', () => {
    const { store } = make();
    store.getState().setPhrase(2, { en: 'x', ro: 'y' });
    store.getState().restorePhrases();
    expect(store.getState().phrases).toEqual(DEFAULT_PHRASES);
  });

  it('sets persistenceDegraded when storage throws', () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    };
    const store = createAppStore(createStorageAdapter(storage));
    expect(store.getState().persistenceDegraded).toBe(false);
    store.getState().setDraft('A');
    expect(store.getState().persistenceDegraded).toBe(true);
    expect(store.getState().draft).toBe('A');
  });
});
