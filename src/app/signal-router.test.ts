import { describe, expect, it } from 'vitest';
import { HelpKnockDetector } from '@/core/commands/help-knock-detector';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { AnswerToken, Token } from '@/core/signal/types';
import { YesNoDecoder } from '@/core/yesno/yesno-decoder';
import { Scanner } from './scanner';
import {
  SignalRouter,
  type LongHoldLike,
  type MorseLike,
  type ScreenId,
  type SignalRouterDeps,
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
  const deps: SignalRouterDeps = {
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
  };
  const router = new SignalRouter(deps);
  return { deps, router, log, state, thresholds, morseTokens, answers, holds: () => holds };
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

  describe('calibrating mode', () => {
    const LONG_HOLD = 3000;

    it('ignores short and longer-than-longHoldMs presses: no tokens, no long-hold', () => {
      const s = setup('spell');
      s.router.setCalibrating(true);
      s.log.length = 0;
      s.state.holdFires = true; // the detector would fire if it were consulted

      s.router.feed(ev('down', 100));
      s.router.tick(150);
      s.router.feed(ev('up', 200)); // short press
      s.router.feed(ev('down', 1000));
      s.router.tick(1000 + LONG_HOLD + 500);
      s.router.feed(ev('up', 1000 + LONG_HOLD + 1000)); // longer than longHoldMs
      s.router.tick(1000 + LONG_HOLD + 1500);

      expect(s.morseTokens).toEqual([]);
      expect(s.holds()).toBe(0);
      expect(s.log).toEqual([]);
    });

    it('does not reach the yes/no decoder or the scanner while calibrating', () => {
      for (const screen of ['yesno', 'phrases'] as const) {
        const s = setup(screen);
        s.router.setCalibrating(true);
        s.log.length = 0;
        s.router.feed(ev('down', 10));
        s.router.feed(ev('up', 5000));
        s.router.tick(6000);
        expect(s.log).toEqual([]);
        expect(s.answers).toEqual([]);
      }
    });

    it('resumes normal decoding and long-hold detection after setCalibrating(false)', () => {
      const s = setup('spell');
      s.router.setCalibrating(true);
      s.router.feed(ev('down', 100));
      s.router.feed(ev('up', 200));
      s.router.setCalibrating(false);
      s.log.length = 0;

      s.router.feed(ev('down', 1000));
      expect(s.log[0]).toBe('hold.feed.down');
      expect(s.log[1]).toMatch(/^morse\d+\.feed\.down$/);
      expect(s.morseTokens).toHaveLength(1);

      s.state.holdFires = true;
      s.router.tick(1000 + LONG_HOLD);
      expect(s.holds()).toBe(1);
    });
  });

  describe('knock events', () => {
    const knock = (t: number): SignalEvent => ({ type: 'pulse', t, source: 'knock', channel: 0 });

    function withHelp(screen: ScreenId) {
      const s = setup(screen);
      const times: number[] = [];
      let fires = 0;
      let on = false;
      const router = new SignalRouter({
        ...s.deps,
        helpKnockDetector: { feed: (t) => (times.push(t), on) },
        onHelpKnockRule: () => fires++,
      });
      return { s, router, times, fires: () => fires, setOn: (v: boolean) => (on = v) };
    }

    it('routes knocks to yesno and phrases, ignores them on spell, never to the long-hold detector', () => {
      for (const [screen, expected] of [
        ['yesno', ['yesno.feed.pulse']],
        ['phrases', ['scanner.feed.pulse']],
        ['spell', []],
      ] as const) {
        const h = withHelp(screen);
        h.router.feed(knock(10));
        expect(h.s.log).toEqual(expected);
        expect(h.times).toEqual([10]);
      }
    });

    it('fires the help rule on every screen, even while blocked', () => {
      for (const screen of ['spell', 'yesno', 'phrases'] as const) {
        const h = withHelp(screen);
        h.setOn(true);
        h.s.state.blocked = true;
        h.router.feed(knock(10));
        expect(h.fires()).toBe(1);
        expect(h.s.log).toEqual([]);
      }
    });

    describe('with the real yes/no decoder, scanner and help detector', () => {
      const SETTLE = 1500;
      function real(screen: ScreenId) {
        const s = setup(screen);
        const answers: AnswerToken[] = [];
        const selected: number[] = [];
        let helps = 0;
        const scanner = new Scanner({ count: 9, intervalMs: 1000 });
        scanner.onSelect((i) => selected.push(i));
        const yesNo = new YesNoDecoder({ settleMs: SETTLE });
        const detector = new HelpKnockDetector();
        const router = new SignalRouter({
          ...s.deps,
          createYesNoDecoder: () => yesNo,
          scanner,
          onAnswer: (a) => answers.push(a),
          helpKnockDetector: detector,
          onHelpKnockRule: () => helps++,
        });
        const run = (times: number[]) => {
          for (const t of times) router.feed(knock(t));
        };
        return { router, answers, selected, run, helps: () => helps };
      }

      it('1 knock gives YES and 2 knocks give NO after the settle tick', () => {
        const one = real('yesno');
        one.run([1000]);
        one.router.tick(1000 + SETTLE - 1);
        expect(one.answers).toEqual([]);
        one.router.tick(1000 + SETTLE);
        expect(one.answers).toEqual([{ kind: 'answer', value: 'yes' }]);

        const two = real('yesno');
        two.run([1000, 1300]);
        two.router.tick(1300 + SETTLE);
        expect(two.answers).toEqual([{ kind: 'answer', value: 'no' }]);
      });

      it('a knock selects the highlighted phrase', () => {
        const h = real('phrases');
        h.run([500]);
        expect(h.selected).toEqual([0]);
      });

      it('8 knocks less than 600 ms apart raise the help rule on every screen', () => {
        for (const screen of ['spell', 'yesno', 'phrases'] as const) {
          const h = real(screen);
          h.run(Array.from({ length: 8 }, (_, i) => 1000 + i * 599));
          expect(h.helps()).toBe(1);
        }
      });

      it('1 or 2 knocks, or 8 knocks with a 600 ms gap, never raise the help rule', () => {
        for (const screen of ['spell', 'yesno', 'phrases'] as const) {
          for (const times of [[1000], [1000, 1200], Array.from({ length: 8 }, (_, i) => 1000 + i * 600)]) {
            const h = real(screen);
            h.run(times);
            expect(h.helps()).toBe(0);
          }
        }
      });
    });

    it('leaves switch events out of the help detector', () => {
      const h = withHelp('yesno');
      h.router.feed(ev('down', 5));
      expect(h.times).toEqual([]);
    });
  });
});
