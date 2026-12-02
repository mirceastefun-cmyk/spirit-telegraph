import { describe, expect, it } from 'vitest';
import { HelpKnockDetector } from '@/core/commands/help-knock-detector';
import type { SignalEvent } from '@/core/signal/signal-event';
import type { AnswerToken, Token } from '@/core/signal/types';
import { TapDecoder } from '@/core/tapcode/tap-decoder';
import type { TapProgress } from '@/core/tapcode/tap-decoder';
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

describe('SignalRouter tap spelling (knock-input 9.2)', () => {
  const knock = (t: number): SignalEvent => ({ type: 'pulse', t, source: 'knock', channel: 0 });
  const burst = (start: number, n: number): number[] => Array.from({ length: n }, (_, i) => start + i * 200);

  function rig(screen: ScreenId = 'spell', tapOn = true) {
    const s = setup(screen);
    const state = { tapOn, blocked: false };
    const tokens: Token[][] = [];
    const progress: TapProgress[] = [];
    let helps = 0;
    const router = new SignalRouter({
      ...s.deps,
      isBlocked: () => state.blocked,
      createTapDecoder: () => new TapDecoder(),
      getTapSpellingEnabled: () => state.tapOn,
      onTapProgress: (p) => progress.push(p),
      onMorseTokens: (t) => tokens.push(t),
      helpKnockDetector: new HelpKnockDetector(),
      onHelpKnockRule: () => helps++,
    });
    /** Knocks `row` then `col` with a 500 ms pause between groups; returns the end time. */
    const letter = (start: number, row: number, col: number): number => {
      const a = burst(start, row);
      const b = burst(a[a.length - 1]! + 500, col);
      for (const t of [...a, ...b]) router.feed(knock(t));
      return b[b.length - 1]!;
    };
    return { router, state, tokens, progress, helps: () => helps, letter };
  }

  it('decodes a letter and publishes it on the spell bus path', () => {
    const r = rig();
    const end = r.letter(1000, 2, 3); // H
    r.router.tick(end + 1300);
    expect(r.tokens).toEqual([[{ kind: 'char', value: 'H' }]]);
    expect(r.helps()).toBe(0);
  });

  it('T, Y, Z and SPEAK never raise Help through the 600 ms rule', () => {
    const r = rig();
    let t = 1000;
    for (const [row, col] of [[4, 4], [5, 4], [5, 5], [6, 3]] as const) {
      t = r.letter(t, row, col) + 1500;
      r.router.tick(t);
      t += 100;
    }
    expect(r.helps()).toBe(0);
    expect(r.tokens.flat().map((k) => (k.kind === 'char' ? k.value : k.kind === 'command' ? k.name : k.kind))).toEqual([
      'T',
      'Y',
      'Z',
      'SPEAK',
    ]);
  });

  it.each([
    ['T', 4, 4, { kind: 'char', value: 'T' }],
    ['Y', 5, 4, { kind: 'char', value: 'Y' }],
    ['Z', 5, 5, { kind: 'char', value: 'Z' }],
    ['SPEAK', 6, 3, { kind: 'command', name: 'SPEAK' }],
  ] as const)('%s (%i+%i) decodes to its token and never raises Help', (_name, row, col, token) => {
    const r = rig();
    const end = r.letter(1000, row, col);
    r.router.tick(end + 1500);
    expect(r.tokens).toEqual([[token]]);
    expect(r.helps()).toBe(0);
  });

  it('8 knocks in one group raise Help once and publish nothing', () => {
    const r = rig();
    for (const t of burst(1000, 8)) r.router.feed(knock(t));
    r.router.tick(5000);
    expect(r.helps()).toBe(1);
    expect(r.tokens).toEqual([]);
  });

  it('still raises Help while blocked, without publishing tokens', () => {
    const r = rig();
    r.state.blocked = true;
    for (const t of burst(1000, 8)) r.router.feed(knock(t));
    expect(r.helps()).toBe(1);
    r.letter(10000, 2, 3);
    r.router.tick(20000);
    expect(r.tokens).toEqual([]);
  });

  it('with tap spelling off, spell ignores knocks and the 600 ms rule raises Help', () => {
    const r = rig('spell', false);
    for (const t of burst(1000, 8)) r.router.feed(knock(t));
    expect(r.helps()).toBe(1);
    expect(r.tokens).toEqual([]);
  });

  it('on other screens the 600 ms rule is kept even when tap spelling is on', () => {
    const r = rig('yesno', true);
    for (const t of burst(1000, 8)) r.router.feed(knock(t));
    expect(r.helps()).toBe(1);
  });

  it('does not carry the Help run over when leaving the spell screen', () => {
    const s = setup('phrases');
    let helps = 0;
    const router = new SignalRouter({
      ...s.deps,
      createTapDecoder: () => new TapDecoder(),
      getTapSpellingEnabled: () => true,
      helpKnockDetector: new HelpKnockDetector(),
      onHelpKnockRule: () => helps++,
    });
    for (const t of burst(1000, 7)) router.feed(knock(t)); // 7 quick knocks on phrases
    router.onScreenChange();
    router.feed(knock(2500)); // 300 ms after the last knock: would be the 8th of the run without the reset
    expect(helps).toBe(0);
  });

  it('reports row and column progress', () => {
    const r = rig();
    for (const t of burst(1000, 2)) r.router.feed(knock(t));
    expect(r.progress.at(-1)).toEqual({ phase: 'row', row: 2, column: 0 });
    r.router.tick(1200 + 500);
    expect(r.progress.at(-1)).toEqual({ phase: 'column', row: 2, column: 0 });
    for (const t of burst(1700, 3)) r.router.feed(knock(t));
    expect(r.progress.at(-1)).toEqual({ phase: 'column', row: 2, column: 3 });
    r.router.tick(1700 + 400 + 1300);
    expect(r.progress.at(-1)).toEqual({ phase: 'idle', row: 0, column: 0 });
  });
});
