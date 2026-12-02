import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

// Validates: Requirements 4.6, 4.7
const FAVICON_URL = '/spirit-telegraph/favicon.svg';

test('built index.html references the favicon under the base path', () => {
  const html = readFileSync(resolve(process.cwd(), 'dist', 'index.html'), 'utf8');
  expect(html).toContain(`href="${FAVICON_URL}"`);
});

test('preview server serves the favicon with 200', async ({ request }) => {
  const response = await request.get(FAVICON_URL);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('svg');
  expect(await response.text()).toContain('<svg');
});
