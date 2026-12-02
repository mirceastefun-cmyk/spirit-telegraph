import fc from "fast-check";
import { describe, it } from "vitest";
import { HelpKnockDetector } from "@/core/commands/help-knock-detector";
import type { SignalEvent } from "@/core/signal/signal-event";
import type { Token } from "@/core/signal/types";
import { TapDecoder } from "@/core/tapcode/tap-decoder";
import { SignalRouter } from "./signal-router";

/**
 * Feature: knock-input, Property 12: With Tap_Spelling on, Help is raised only by a group of 8 or more knocks
 *
 * **Validates: Requirements 13.9, 13.10, 13.11**
 */
const TICK_MS = 50;

/** A symbol: a row group and a column group, 1-7 knocks each (6+ columns and 7 rows decode as unknown). */
const symbolArb = fc.record({
  row: fc.integer({ min: 1, max: 7 }),
  col: fc.integer({ min: 1, max: 7 }),
});

const gapsArb = fc.record({
  intra: fc.integer({ min: 100, max: 350 }),
  between: fc.constantFrom(500, 500, 520, 600, 700),
  letter: fc.integer({ min: 1200, max: 2000 }),
});

type Symbol = { row: number; col: number };

/** Drives a real router (real TapDecoder and HelpKnockDetector) with ticks between events. */
function run(
  groups: number[][],
  gaps: { intra: number; between: number; letter: number },
  extra?: { at: number; size: number },
) {
  let helps = 0;
  const tokens: Token[][] = [];
  const router = new SignalRouter({
    createMorseDecoder: () => ({
      feed: () => [],
      tick: () => [],
      thresholds: { longHoldMs: 3000 },
    }),
    createYesNoDecoder: () => ({ feed: () => null, tick: () => null }),
    longHoldDetector: {
      feed: () => undefined,
      tick: () => false,
      setLongHoldMs: () => undefined,
    },
    createTapDecoder: () => new TapDecoder(),
    getTapSpellingEnabled: () => true,
    scanner: { feed: () => undefined },
    getActiveScreen: () => "spell",
    isBlocked: () => false,
    getLongHoldMs: () => 3000,
    onMorseTokens: (t) => tokens.push(t),
    onAnswer: () => undefined,
    onLongHold: () => undefined,
    helpKnockDetector: new HelpKnockDetector(),
    onHelpKnockRule: () => void helps++,
  });

  // Build a flat list of [time, isKnock] with group boundaries: each entry is a list of group sizes per symbol.
  let now = 0;
  const feedKnock = (t: number): void => {
    for (; now + TICK_MS < t; now += TICK_MS) router.tick(now + TICK_MS);
    now = t;
    router.feed({
      type: "pulse",
      t,
      source: "knock",
      channel: 0,
    } satisfies SignalEvent);
  };
  let t = 1000;
  const symbols: number[][] = extra
    ? [...groups.slice(0, extra.at), [extra.size], ...groups.slice(extra.at)]
    : groups;
  symbols.forEach((sym, si) => {
    if (si > 0) t += gaps.letter;
    sym.forEach((size, gi) => {
      if (gi > 0) t += gaps.between;
      for (let k = 0; k < size; k++) {
        if (k > 0) t += gaps.intra;
        feedKnock(t);
      }
    });
  });
  // Let the last symbol flush.
  for (let end = t + 5000; now < end; now += TICK_MS)
    router.tick(now + TICK_MS);
  return helps;
}

const toGroups = (symbols: Symbol[]): number[][] =>
  symbols.map((s) => [s.row, s.col]);

describe("SignalRouter with tap spelling on (Property 12)", () => {
  it("never raises Help for row/column groups of 1-7 knocks", () => {
    fc.assert(
      fc.property(
        fc.array(symbolArb, { minLength: 1, maxLength: 12 }),
        gapsArb,
        (symbols, gaps) => {
          return run(toGroups(symbols), gaps) === 0;
        },
      ),
      { numRuns: 150 },
    );
  });

  it("raises Help exactly once when a group of 8 or more knocks is inserted", () => {
    fc.assert(
      fc.property(
        fc.array(symbolArb, { minLength: 0, maxLength: 8 }),
        gapsArb,
        fc.integer({ min: 8, max: 12 }),
        fc.nat(),
        (symbols, gaps, size, pos) => {
          const at = symbols.length === 0 ? 0 : pos % (symbols.length + 1);
          return run(toGroups(symbols), gaps, { at, size }) === 1;
        },
      ),
      { numRuns: 150 },
    );
  });
});
