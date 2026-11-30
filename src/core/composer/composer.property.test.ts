// Feature: signal-core, Property 8: Composer BACKSPACE/CLEAR round-trip
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { Composer, MAX_BUFFER_LENGTH } from './composer';

function seeded(initial: string): Composer {
  const composer = new Composer();
  for (const value of initial) {
    composer.apply({ kind: 'char', value });
  }
  return composer;
}

describe('Property 8: Composer BACKSPACE/CLEAR round-trip', () => {
  /** **Validates: Requirements 10** (implements R11.8) */
  it('BACKSPACE after inserting a char restores the previous buffer', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 9999 }),
        fc.char(),
        (initial, c) => {
          const composer = seeded(initial);
          const bufferBefore = composer.buffer;
          fc.pre(bufferBefore.length < MAX_BUFFER_LENGTH);
          composer.apply({ kind: 'char', value: c });
          composer.apply({ kind: 'command', name: 'BACKSPACE' });
          expect(composer.buffer).toBe(bufferBefore);
        },
      ),
      { numRuns: 100 },
    );
  });

  /** **Validates: Requirements 10** (implements R11.8) */
  it('confirmClear empties any buffer', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 9999 }), (initial) => {
        const composer = seeded(initial);
        composer.confirmClear();
        expect(composer.buffer).toBe('');
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Adversarial properties (QA pass)
// ---------------------------------------------------------------------------

type ComposerToken = Parameters<Composer['apply']>[0];

const commandNames = [
  'SPACE',
  'BACKSPACE',
  'ACCEPT_SUGGESTION',
  'NEXT_SUGGESTION',
  'SPEAK',
  'CLEAR',
  'HELP',
] as const;

const tokenArb: fc.Arbitrary<ComposerToken> = fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom('A', 'B', 'Z', '0', '?').map((value): ComposerToken => ({ kind: 'char', value })) },
  { weight: 2, arbitrary: fc.constant<ComposerToken>({ kind: 'space' }) },
  { weight: 3, arbitrary: fc.constantFrom(...commandNames).map((name): ComposerToken => ({ kind: 'command', name })) },
  { weight: 1, arbitrary: fc.constant<ComposerToken>({ kind: 'unknown' }) },
  { weight: 1, arbitrary: fc.constantFrom<'yes' | 'no'>('yes', 'no').map((value): ComposerToken => ({ kind: 'answer', value })) },
);

/** Independent reference model of R10 for tokens with single-character values. */
function modelApply(buffer: string, token: ComposerToken): string {
  if (token.kind === 'char') return buffer.length < MAX_BUFFER_LENGTH ? buffer + token.value : buffer;
  if (token.kind === 'space' || (token.kind === 'command' && token.name === 'SPACE')) {
    return buffer === '' || buffer.endsWith(' ') ? buffer : buffer + ' ';
  }
  if (token.kind === 'command' && token.name === 'BACKSPACE') return buffer.slice(0, -1);
  return buffer;
}

describe('Composer adversarial properties', () => {
  it('C1: matches the reference model and its events agree with the buffer after every token', () => {
    fc.assert(
      fc.property(fc.array(tokenArb, { maxLength: 200 }), (tokens) => {
        const c = new Composer();
        let model = '';
        for (const token of tokens) {
          const events = c.apply(token);
          model = modelApply(model, token);
          if (c.buffer !== model) return false;
          for (const e of events) {
            if ('buffer' in e && e.buffer !== c.buffer) return false;
            if ((e.type === 'clear-requested' || e.type === 'speak-requested') && e.text !== c.buffer) {
              return false;
            }
          }
        }
        return !c.buffer.includes('  ') && !c.buffer.startsWith(' ');
      }),
      { numRuns: 200 },
    );
  });

  it('C2: non-editing tokens never change the buffer (CLEAR only requests, never clears)', () => {
    fc.assert(
      fc.property(fc.array(tokenArb, { maxLength: 60 }), (tokens) => {
        const c = new Composer();
        for (const t of tokens) c.apply(t);
        const before = c.buffer;
        const inert: ComposerToken[] = [
          { kind: 'command', name: 'CLEAR' },
          { kind: 'command', name: 'SPEAK' },
          { kind: 'command', name: 'HELP' },
          { kind: 'command', name: 'ACCEPT_SUGGESTION' },
          { kind: 'command', name: 'NEXT_SUGGESTION' },
          { kind: 'unknown' },
          { kind: 'answer', value: 'yes' },
        ];
        for (const t of inert) c.apply(t);
        return c.buffer === before;
      }),
      { numRuns: 100 },
    );
  });

  it('C3: BACKSPACE on an empty buffer is a no-op returning no events, however many times it is applied', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 50 }), (n) => {
        const c = new Composer();
        for (let i = 0; i < n; i++) {
          if (c.apply({ kind: 'command', name: 'BACKSPACE' }).length !== 0) return false;
        }
        return c.buffer === '';
      }),
      { numRuns: 50 },
    );
  });

  it('C4: confirmClear and reset are idempotent and leave a usable composer', () => {
    fc.assert(
      fc.property(fc.array(tokenArb, { maxLength: 40 }), (tokens) => {
        const c = new Composer();
        for (const t of tokens) c.apply(t);
        c.confirmClear();
        c.confirmClear();
        c.reset();
        const events = c.apply({ kind: 'char', value: 'A' });
        return c.buffer === 'A' && events.length === 1;
      }),
      { numRuns: 100 },
    );
  });

  it('C5: the buffer never exceeds MAX_BUFFER_LENGTH for any token near the limit', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: MAX_BUFFER_LENGTH - 3, max: MAX_BUFFER_LENGTH }),
        fc.array(tokenArb, { maxLength: 12 }),
        (fill, tokens) => {
          const c = new Composer();
          for (let i = 0; i < fill; i++) c.apply({ kind: 'char', value: 'A' });
          for (const t of tokens) {
            c.apply(t);
            if (c.buffer.length > MAX_BUFFER_LENGTH) return false;
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('Composer regression: buffer cap', () => {
  // Cause: appendSpace() has no length guard (only the char branch checks
  // MAX_BUFFER_LENGTH), so a SPACE at exactly 10000 characters yields 10001.
  it('R1: a space token at a full buffer does not grow it past MAX_BUFFER_LENGTH', () => {
    const c = new Composer();
    for (let i = 0; i < MAX_BUFFER_LENGTH; i++) c.apply({ kind: 'char', value: 'A' });
    c.apply({ kind: 'space' });
    expect(c.buffer.length).toBeLessThanOrEqual(MAX_BUFFER_LENGTH);
  });

  it('R2: the SPACE command at a full buffer does not grow it past MAX_BUFFER_LENGTH', () => {
    const c = new Composer();
    for (let i = 0; i < MAX_BUFFER_LENGTH; i++) c.apply({ kind: 'char', value: 'A' });
    c.apply({ kind: 'command', name: 'SPACE' });
    expect(c.buffer.length).toBeLessThanOrEqual(MAX_BUFFER_LENGTH);
  });
});

// Feature: speak-app, Property 9: replaceCurrentWord changes only the last word
describe('Property 9: replaceCurrentWord changes only the last word', () => {
  /** **Validates: Requirements 11.19, 11.20** */
  it('keeps everything up to and including the last space and replaces the rest with the word', () => {
    // Spaces are weighted in so buffers with and without spaces are both common.
    const textArb = fc.stringOf(fc.constantFrom('a', 'B', 'z', '1', ' ', ' ', 'ă'), { maxLength: 200 });
    const wordArb = fc.string({ maxLength: 50 });
    fc.assert(
      fc.property(textArb, wordArb, (initial, word) => {
        const composer = seeded(initial);
        const original = composer.buffer;
        const head = original.slice(0, original.lastIndexOf(' ') + 1);
        composer.replaceCurrentWord(word);
        expect(composer.buffer).toBe(head + word);
        expect(composer.buffer.startsWith(head)).toBe(true);
      }),
      { numRuns: 200, verbose: true },
    );
  });
});
