// Copies each @fontsource package's LICENSE into dist/licenses/fonts (speak-app R1.6).
// Run after `vite build`: node scripts/copy-font-licenses.mjs
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const packages = ['atkinson-hyperlegible', 'special-elite'];
const outDir = join(root, 'dist', 'licenses', 'fonts');

mkdirSync(outDir, { recursive: true });
for (const name of packages) {
  const src = join(root, 'node_modules', '@fontsource', name, 'LICENSE');
  if (!existsSync(src)) {
    console.error(`Missing license for @fontsource/${name}: ${src}`);
    process.exit(1);
  }
  copyFileSync(src, join(outDir, `${name}-LICENSE.txt`));
  console.log(`Copied license for ${name}`);
}
