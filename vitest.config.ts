import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  test: {
    environment: 'node',
    // Vitest 3 still supports environmentMatchGlobs (deprecated in favour of projects).
    environmentMatchGlobs: [
      ['src/core/**', 'node'],
      ['src/**/*.test.tsx', 'jsdom'],
    ],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'data/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**', 'tests/e2e/**'],
    setupFiles: ['./src/test-setup.ts'],
    // Keep CSS contents so tokens.css?raw can be parsed by the contrast test.
    css: { include: [/tokens\.css/] },
    reporters: ['verbose'],
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
