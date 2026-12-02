import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const svg = readFileSync(join(root, 'public', 'favicon.svg'), 'utf8');
const html = readFileSync(join(root, 'index.html'), 'utf8');

const SEANCE_PALETTE = ['#120d0b', '#1e1512', '#f3e9d2', '#c9a227', '#ffb347'];

describe('favicon.svg (speak-fixes R4)', () => {
  it('has a 16x16 viewBox', () => {
    expect(svg).toMatch(/viewBox="0 0 16 16"/);
  });

  it('contains no script, image or animation elements', () => {
    for (const forbidden of ['<script', '<image', '<animate', '<set', '@keyframes']) {
      expect(svg.toLowerCase()).not.toContain(forbidden);
    }
  });

  it('has no external href or xlink:href', () => {
    const hrefs = [...svg.matchAll(/(?:xlink:)?href\s*=\s*"([^"]*)"/g)].map((m) => m[1] ?? '');
    for (const h of hrefs) expect(h).not.toMatch(/^https?:/i);
    expect(svg).not.toMatch(/url\(\s*['"]?https?:/i);
  });

  it('uses only Seance_Palette colours', () => {
    const colours = [...svg.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase());
    expect(colours.length).toBeGreaterThan(0);
    for (const c of colours) expect(SEANCE_PALETTE).toContain(c);
  });

  it('draws a flame in the candle colour distinct from the body', () => {
    expect(svg).toContain('#ffb347');
    expect(svg).toContain('#f3e9d2');
  });
});

describe('index.html favicon link', () => {
  it('links the SVG icon through %BASE_URL%', () => {
    expect(html).toMatch(
      /<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href="%BASE_URL%favicon\.svg"\s*\/?>/,
    );
  });
});
