import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}/spirit-telegraph/`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Builds, then runs `vite preview` on the /spirit-telegraph/ base path.
    command: 'node scripts/e2e-server.mjs',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
