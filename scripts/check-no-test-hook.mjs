// Fails if any file in the build output contains the knock test hook name.
// Run after a normal build: `node scripts/check-no-test-hook.mjs [dir]` (default: dist).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const NEEDLE = '__spiritTelegraphKnockTestHook';
const root = process.argv[2] ?? 'dist';

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

const hits = [];
for (const file of walk(root)) {
  if (readFileSync(file).includes(NEEDLE)) hits.push(file);
}

if (hits.length > 0) {
  console.error(`${NEEDLE} found in build output:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`OK: ${NEEDLE} is absent from ${root}.`);
