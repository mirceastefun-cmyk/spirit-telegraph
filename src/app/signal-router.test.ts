import { describe, expect, it } from 'vitest';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { AnswerToken, Token } from '@/core/signal/types';
import {
  SignalRouter,
  type LongHoldLike,
  type MorseLike,
  type ScreenId,
  type YesNoLike,
} from './signal-router';

const ev = (type: SignalEvent['type'], t: number): SignalEvent => ({ type, t, source: 'switch', channel: 0 });

function setup(initial: ScreenId = 'spell') {
  const log: string[] = [];
  const state = { screen: initial, blocked: false, holdFires: false, morseLongHold: 3000, setting: 3000 };
  const thresholds: number[] = [];
  let morseCount = 0;
  const morseTokens: Token[][] = [];
  const answers: AnswerToken[] = [];
  let holds = 0;

  const makeMorse = (): MorseLike => {
    const id = ++morseCount;
    return {
      feed: (e) => {
        log.push(`morse${id}.feed.${e.type}`);
        return [{ kind: 'space' }];
      },
      tick: () => {
        log.push(`morse${id}.tick`);
        return [];
      },
      get thresholds() {
        return { longHoldMs: state.morseLongHold };
      },
    };
  };
  const makeYesNo = (): YesNoLike => ({
    feed: (e) => {
      log.push(`yesno.feed.${e.type}`);
      return { kind: 'answer', value: 'yes' };
    },
    tick: () => {
      log.push('yesno.tick');
      return null;
    },
  });
  const detector: LongHoldLike = {
    feed: (e) => log.push(`hold.feed.${e.type}`),
    tick: () => state.holdFires,
    setLongHoldMs: (ms) => thresholds.push(ms),
  };
  const router = new SignalRouter({
    createMorseDecoder: makeMorse,
    createYesNoDecoder: makeYesNo,
    longHoldDetector: detector,
    scanner: { feed: (e) => log.push(`scanner.feed.${e.type}`), tick: () => log.push('scanner.tick') },
    getActiveScreen: () => state.screen,
    isBlocked: () => state.blocked,
    getLongHoldMs: () => state.setting,
    onMorseTokens: (t) => morseTokens.push(t),
    onAnswer: (a) => answers.push(a),
    onLongHold: () => holds++,
  });
  return { router, log, state, thresholds, morseTokens, answers, holds: () => holds };
}

describe('SignalRouter', () => {
  it('routes to the decoder of the active screen and always feeds the detector', () => {
    const s = setup('spell');
    s.router.feed(ev('down', 10));
    expect(s.log).toEqual(['hold.feed.down', 'morse1.feed.down']);
    expect(s.morseTokens).toHaveLength(1);

    s.log.length = 0;
    s.state.screen = 'yesno';
    s.router.feed(ev('down', 20));
    expect(s.log).toEqual(['hold.feed.down', 'yesno.feed.down']);
    expect(s.answers).toEqual([{ kind: 'answer', value: 'yes' }]);

    s.log.length = 0;
    s.state.screen = 'phrases';
    s.router.feed(ev('down', 30));
    expect(s.log).toEqual(['hold.feed.down', 'scanner.feed.down']);
  });

  it('ticks the active decoder', () => {
    const s = setup('yesno');
    s.router.tick(100);
    expect(s.log).toEqual(['yesno.tick']);
  });

  it('feeds only the detector while blocked, and still reports long holds', () => {
    const s = setup('spell');
    s.state.blocked = true;
    s.state.holdFires = true;
    s.router.feed(ev('down', 10));
    s.router.tick(5000);
    expect(s.log).toEqual(['hold.feed.down']);
    expect(s.holds()).toBe(1);
  });

  it('sets the detector threshold per screen (max on spell)', () => {
    const s = setup('spell');
    s.state.setting = 2000;
    s.state.morseLongHold = 4500;
    s.router.tick(1);
    s.state.screen = 'yesno';
    s.router.tick(2);
    expect(s.thresholds).toEqual([4500, 2000]);
  });

  it('discards partial decoder state on screen change', () => {
    const s = setup('spell');
    s.router.feed(ev('down', 10));
    s.router.onScreenChange();
    s.log.length = 0;
    s.router.feed(ev('up', 20));
    expect(s.log).toEqual(['hold.feed.up', 'morse2.feed.up']);
  });

  it('releases the detector on screen change', () => {
    const s = setup('spell');
    s.router.onScreenChange();
    expect(s.log).toContain('hold.feed.up');
  });
});
