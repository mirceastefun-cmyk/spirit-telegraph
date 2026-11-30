# Data files

## words-en.json, words-ro.json

Word-frequency lists (JSON arrays of 3,000 strings each, most frequent first) used for word completion.

- **Source:** [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords), 2018 content, derived from OpenSubtitles.
  - https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt
  - https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/ro/ro_50k.txt
- **License:** CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). These derived lists remain under CC BY-SA 4.0.
- **Retrieved:** 2026-11-30
- **Filtering** (`scripts/build-word-lists.mjs`, run with `npm run build:words`):
  - lowercase;
  - Romanian: normalise cedilla ş→ș and ţ→ț;
  - keep only words made of letters (English a-z; Romanian a-z plus ă â î ș ț);
  - drop single-letter words and duplicates;
  - keep the top 3,000 remaining words in source order.

The script is a developer-time tool and is not part of CI or the runtime.
