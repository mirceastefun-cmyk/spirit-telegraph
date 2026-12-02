import fc from 'fast-check';
import { describe, it } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { AnswerToken, Token } from '@/core/signal/types';
import { SignalRouter } from './signal-router';

/**
 * Feature: knock-input, Property 11: Spell screen without Tap_Spelling ignores Knock_Events except for Help
 *
 * **Validates: Requirements 9.4, 11.6**
 */
describe('SignalRouter knock events on the spell screen (Property 11)', () => {
  it('produces no tokens, answers or selections, and the help detector sees every knock', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 5000 }), { maxLength: 40 }),
        (gaps) => {
          let t = 0;
          const knocks: SignalEvent[] = gaps.map((g) => {
            t += g;
            return { type: 'pulse', t, source: 'knock', channel: 0 };
          });
          const seen: number[] = [];
          let morseTokens = 0;
          let answers = 0;
          let selections = 0;
          let decoderCalls = 0;
          let holdCalls = 0;
          const router = new SignalRouter({
            createMorseDecoder: () => ({
              feed: () => (decoderCalls++, [] as Token[]),
              tick: () => [] as Token[],
              thresholds: { longHoldMs: 3000 },
            }),
            createYesNoDecoder: () => ({
              feed: () => (decoderCalls++, null as AnswerToken | null),
              tick: () => null,
            }),
            longHoldDetector: { feed: () => void holdCalls++, tick: () => false, setLongHoldMs: () => undefined },
            scanner: { feed: () => void selections++ },
            getActiveScreen: () => 'spell',
            isBlocked: () => false,
            getLongHoldMs: () => 3000,
            onMorseTokens: () => void morseTokens++,
            onAnswer: () => void answers++,
            onLongHold: () => undefined,
            helpKnockDetector: { feed: (x) => (seen.push(x), false) },
          });
          const before = holdCalls; // construction does not feed; onScreenChange is not called here
          for (const e of knocks) router.feed(e);
          return (
            morseTokens === 0 &&
            answers === 0 &&
            selections === 0 &&
            decoderCalls === 0 &&
            holdCalls === before &&
            seen.length === knocks.length &&
            seen.every((x, i) => x === knocks[i]?.t)
          );
        },
      ),
      { numRuns: 150, verbose: true },
    );
  });
});
