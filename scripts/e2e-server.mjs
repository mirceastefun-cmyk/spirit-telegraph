// Builds the app, then serves it with `vite preview` (base path /spirit-telegraph/).
// Used by playwright.config.ts as the webServer command. Works in PowerShell and any other shell.
import { spawn, spawnSync } from 'node:child_process';

const build = spawnSync('npm run build', {
  stdio: 'inherit',
  shell: true,
  // Only the e2e build exposes the knock test hook (knock-input R7.5, R7.6).
  env: { ...process.env, VITE_KNOCK_TEST_HOOK: '1' },
});
if (build.status !== 0) {
  process.exit(build.status ?? 1);
}

const preview = spawn('npm run preview -- --port 4173 --strictPort', {
  stdio: 'inherit',
  shell: true,
});
preview.on('exit', (code) => process.exit(code ?? 0));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    preview.kill();
    process.exit(0);
  });
}
