import { afterEach } from 'vitest';

// Unmount rendered React trees after each test (jsdom only; node tests have no DOM).
afterEach(async () => {
  if (typeof document === 'undefined') return;
  const { cleanup } = await import('@testing-library/react');
  cleanup();
});
