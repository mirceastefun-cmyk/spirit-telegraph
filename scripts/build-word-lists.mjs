// Developer-time tool: builds data/words-en.json and data/words-ro.json from
// hermitdave/FrequencyWords (CC BY-SA 4.0). Not run in CI or at runtime.
// Usage: npm run build:words
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018';
const TOP = 3000;

const LANGS = {
  en: { url: `${BASE}/en/en_50k.txt`, letters: /^[a-z]+$/u },
  ro: { url: `${BASE}/ro/ro_50k.txt`, letters: /^[a-zăâîșț]+$/u },
};

/** Lowercase, normalise cedilla forms to comma-below forms. */
function normalise(word, lang) {
  const w = word.toLowerCase();
  return lang === 'ro' ? w.replaceAll('ş', 'ș').replaceAll('ţ', 'ț') : w;
}

/** Parses "word count" lines, filters and returns the top unique words. */
export function extractWords(text, lang) {
  const { letters } = LANGS[lang];
  const seen = new Set();
  const out = [];
  for (const line of text.split(/\r?\n/u)) {
    const raw = line.trim().split(/\s+/u)[0];
    if (!raw) continue;
    const word = normalise(raw, lang);
    // Single letters are useless for word completion; keep length >= 2.
    if (word.length < 2 || !letters.test(word) || seen.has(word)) continue;
    seen.add(word);
    out.push(word);
    if (out.length === TOP) break;
  }
  return out;
}

async function main() {
  const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
  await mkdir(dataDir, { recursive: true });
  for (const lang of Object.keys(LANGS)) {
    const { url } = LANGS[lang];
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
    const words = extractWords(await res.text(), lang);
    if (words.length !== TOP) throw new Error(`${lang}: only ${words.length} words`);
    await writeFile(`${dataDir}words-${lang}.json`, JSON.stringify(words, null, 0) + '\n', 'utf8');
    console.log(`wrote data/words-${lang}.json (${words.length} words)`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
