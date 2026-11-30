import { describe, expect, it } from 'vitest';
import { applyTheme, resolveTheme, themeAttributes } from './apply-theme';
import css from './tokens.css?raw';

describe('resolveTheme', () => {
  it('honours an explicit choice regardless of prefers-contrast', () => {
    expect(resolveTheme('seance', true)).toBe('seance');
    expect(resolveTheme('daylight', false)).toBe('daylight');
  });

  it('auto follows prefers-contrast: more', () => {
    expect(resolveTheme('auto', true)).toBe('daylight');
    expect(resolveTheme('auto', false)).toBe('seance');
  });
});

describe('themeAttributes / applyTheme', () => {
  it('maps large text to a data attribute', () => {
    expect(themeAttributes('auto', false, true)['data-large-text']).toBe('true');
    expect(themeAttributes('auto', false, false)['data-large-text']).toBe('false');
  });

  it('sets both attributes on the target', () => {
    const attrs = new Map<string, string>();
    applyTheme({ setAttribute: (n, v) => void attrs.set(n, v) }, 'auto', true, true);
    expect(attrs.get('data-theme')).toBe('daylight');
    expect(attrs.get('data-large-text')).toBe('true');
  });
});

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Missing block ${selector}`);
  const body = css.slice(start, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]!] = m[2]!;
  return out;
}

describe('token contrast (R1.4)', () => {
  const seance = block(':root');
  const daylight = { ...seance, ...block(":root[data-theme='daylight']") };
  const pairs = ['message', 'answer-yes', 'answer-no'] as const;

  for (const [name, tokens] of [
    ['seance', seance],
    ['daylight', daylight],
  ] as const) {
    for (const pair of pairs) {
      it(`${name} ${pair} is at least 7:1`, () => {
        const fg = tokens[`--${pair}-fg`];
        const bg = tokens[`--${pair}-bg`];
        expect(fg).toBeDefined();
        expect(bg).toBeDefined();
        expect(contrast(fg!, bg!)).toBeGreaterThanOrEqual(7);
      });
    }
  }
});
