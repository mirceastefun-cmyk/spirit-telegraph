import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PHRASES,
  DEFAULT_SETTINGS,
  STORAGE_PREFIX,
  createStorageAdapter,
  sanitiseSettings,
  type Settings,
  type StorageLike,
} from './storage-adapter';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

const settingsArb: fc.Arbitrary<Settings> = fc.record({
  theme: fc.constantFrom('seance', 'daylight', 'auto'),
  uiLanguage: fc.constantFrom('en', 'ro'),
  speechLanguage: fc.constantFrom('en', 'ro-RO'),
  voiceURI: fc.option(fc.string(), { nil: null }),
  rate: fc.double({ min: 0.5, max: 2, noNaN: true }),
  longHoldMs: fc.integer({ min: 1500, max: 10000 }),
  settleMs: fc.integer({ min: 500, max: 10000 }),
  typingSpeedMs: fc.integer({ min: 60, max: 600 }),
  scanIntervalMs: fc.integer({ min: 500, max: 10000 }),
  sounderOn: fc.boolean(),
  vibrationOn: fc.boolean(),
  alarmVolume: fc.double({ min: 0, max: 1, noNaN: true }),
  twoSwitchMode: fc.boolean(),
  largeText: fc.boolean(),
  knockEnabled: fc.boolean(),
  knockSensitivity: fc.constantFrom('low', 'medium', 'high'),
  tapSpellingEnabled: fc.boolean(),
}) as fc.Arbitrary<Settings>;

describe('storage adapter', () => {
  it('returns defaults when nothing is saved', () => {
    const a = createStorageAdapter(memoryStorage());
    expect(a.loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(a.loadPhrases()).toEqual(DEFAULT_PHRASES);
    expect(a.loadDraft()).toBe('');
    expect(a.loadPersonalVocabulary()).toEqual([]);
    expect(a.loadMessageHistory()).toEqual([]);
    expect(a.isDegraded()).toBe(false);
  });

  it('round-trips every slice under prefixed keys', () => {
    const s = memoryStorage();
    const a = createStorageAdapter(s);
    const settings = { ...DEFAULT_SETTINGS, theme: 'daylight' as const };
    const phrases = DEFAULT_PHRASES.map((p) => ({ en: p.en + '!', ro: p.ro }));
    a.saveSettings(settings);
    a.savePhrases(phrases);
    a.saveDraft('HELLO');
    a.savePersonalVocabulary([{ word: 'apă', useCount: 2 }]);
    a.saveMessageHistory([{ text: 'hi', atMs: 5 }]);
    expect([...s.data.keys()].every((k) => k.startsWith(STORAGE_PREFIX))).toBe(true);
    const b = createStorageAdapter(s);
    expect(b.loadSettings()).toEqual(settings);
    expect(b.loadPhrases()).toEqual(phrases);
    expect(b.loadDraft()).toBe('HELLO');
    expect(b.loadPersonalVocabulary()).toEqual([{ word: 'apă', useCount: 2 }]);
    expect(b.loadMessageHistory()).toEqual([{ text: 'hi', atMs: 5 }]);
  });

  it('survives a throwing localStorage and sets the degraded flag', () => {
    const a = createStorageAdapter(throwing);
    expect(() => a.saveDraft('x')).not.toThrow();
    expect(a.loadDraft()).toBe('');
    expect(a.loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(a.isDegraded()).toBe(true);
  });

  it('sets degraded when only writes throw', () => {
    const a = createStorageAdapter({
      getItem: () => null,
      setItem: throwing.setItem,
    });
    expect(a.isDegraded()).toBe(false);
    a.saveDraft('x');
    expect(a.isDegraded()).toBe(true);
  });

  it('is degraded with no storage available', () => {
    const a = createStorageAdapter(null);
    expect(a.loadDraft()).toBe('');
    expect(a.isDegraded()).toBe(true);
  });

  it.each([
    ['settings', 'loadSettings', DEFAULT_SETTINGS],
    ['phrases', 'loadPhrases', DEFAULT_PHRASES],
    ['draft', 'loadDraft', ''],
    ['personalVocabulary', 'loadPersonalVocabulary', []],
    ['messageHistory', 'loadMessageHistory', []],
  ] as const)(
    'falls back to default for malformed %s without touching other keys',
    (key, method, def) => {
      for (const bad of ['{not json', '42', 'null', '[1,2]', '"str"', '{"a":1}']) {
        const s = memoryStorage();
        s.setItem(STORAGE_PREFIX + 'draft', JSON.stringify('keep me'));
        s.setItem(STORAGE_PREFIX + key, bad);
        const a = createStorageAdapter(s);
        const result = a[method]();
        if (key === 'settings' && bad === '{"a":1}') {
          expect(result).toEqual(DEFAULT_SETTINGS);
        } else if (!(key === 'draft' && bad === '"str"')) {
          expect(result).toEqual(def);
        }
        if (key !== 'draft') expect(a.loadDraft()).toBe('keep me');
        expect(a.isDegraded()).toBe(false);
      }
    },
  );

  it('rejects phrases with the wrong count or shape', () => {
    const s = memoryStorage();
    s.setItem(STORAGE_PREFIX + 'phrases', JSON.stringify([{ en: 'a', ro: 'b' }]));
    expect(createStorageAdapter(s).loadPhrases()).toEqual(DEFAULT_PHRASES);
  });

  it('clamps out-of-range settings on load', () => {
    const s = memoryStorage();
    s.setItem(
      STORAGE_PREFIX + 'settings',
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        rate: 9,
        longHoldMs: 10,
        settleMs: 99999,
        scanIntervalMs: -1,
        alarmVolume: 3,
      }),
    );
    const l = createStorageAdapter(s).loadSettings();
    expect(l.rate).toBe(2);
    expect(l.longHoldMs).toBe(1500);
    expect(l.settleMs).toBe(10000);
    expect(l.scanIntervalMs).toBe(500);
    expect(l.alarmVolume).toBe(1);
  });

  it('replaces wrong-typed settings fields with their defaults', () => {
    const r = sanitiseSettings({
      rate: 'fast',
      theme: 'neon',
      sounderOn: 'yes',
    });
    expect(r).toEqual(DEFAULT_SETTINGS);
  });

  describe('typingSpeedMs (speak-fixes R1.1, R1.3, R1.7, R1.8, R1.9)', () => {
    it('defaults to 150', () => {
      expect(DEFAULT_SETTINGS.typingSpeedMs).toBe(150);
      expect(createStorageAdapter(memoryStorage()).loadSettings().typingSpeedMs).toBe(150);
    });

    it.each([
      [-5, 60],
      [1000, 600],
      ['150', 150],
      [NaN, 150],
      [undefined, 150],
      [120.6, 121],
      [Infinity, 150],
      [60, 60],
      [600, 600],
    ])('sanitises %s to %s', (input, expected) => {
      const r = sanitiseSettings({ ...DEFAULT_SETTINGS, typingSpeedMs: input });
      expect(r?.typingSpeedMs).toBe(expected);
    });

    it('defaults when the field is missing entirely', () => {
      expect(sanitiseSettings({})?.typingSpeedMs).toBe(150);
    });

    it('keeps the value after save then load', () => {
      const s = memoryStorage();
      createStorageAdapter(s).saveSettings({
        ...DEFAULT_SETTINGS,
        typingSpeedMs: 240,
      });
      expect(createStorageAdapter(s).loadSettings().typingSpeedMs).toBe(240);
    });
  });

  describe('knock settings (knock-input R1.2, R1.7, R1.8, R4.2, R4.5, R4.6)', () => {
    it('defaults to off and medium', () => {
      expect(DEFAULT_SETTINGS.knockEnabled).toBe(false);
      expect(DEFAULT_SETTINGS.knockSensitivity).toBe('medium');
      const l = createStorageAdapter(memoryStorage()).loadSettings();
      expect(l.knockEnabled).toBe(false);
      expect(l.knockSensitivity).toBe('medium');
    });

    it('keeps both values after save then load', () => {
      const s = memoryStorage();
      createStorageAdapter(s).saveSettings({
        ...DEFAULT_SETTINGS,
        knockEnabled: true,
        knockSensitivity: 'high',
      });
      const l = createStorageAdapter(s).loadSettings();
      expect(l.knockEnabled).toBe(true);
      expect(l.knockSensitivity).toBe('high');
    });

    it('falls back to defaults for invalid values', () => {
      for (const [enabled, sens] of [
        ['yes', 'loud'],
        [1, 3],
        [null, null],
        [{}, ''],
      ]) {
        const l = sanitiseSettings({
          knockEnabled: enabled,
          knockSensitivity: sens,
        });
        expect(l?.knockEnabled).toBe(false);
        expect(l?.knockSensitivity).toBe('medium');
      }
    });

    it('falls back to defaults when the fields are missing from older saved settings', () => {
      const s = memoryStorage();
      s.setItem(STORAGE_PREFIX + 'settings', JSON.stringify({ rate: 1.5 }));
      const l = createStorageAdapter(s).loadSettings();
      expect(l.rate).toBe(1.5);
      expect(l.knockEnabled).toBe(false);
      expect(l.knockSensitivity).toBe('medium');
    });
  });

  it('serialise then parse returns equal settings (R12.7)', () => {
    fc.assert(
      fc.property(settingsArb, (settings) => {
        const s = memoryStorage();
        const a = createStorageAdapter(s);
        a.saveSettings(settings);
        expect(a.loadSettings()).toEqual(settings);
        expect(JSON.parse(JSON.stringify(settings))).toEqual(settings);
      }),
      { numRuns: 150 },
    );
  });
});
