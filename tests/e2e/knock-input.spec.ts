import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Knock smoke tests through the e2e-only hook. Implements knock-input R7.5, R9.1, R9.2, R11.3.
 *
 * Knocks are injected with `injectKnock(performance.now())`, so no real microphone is needed.
 * Turning knock input on in Settings still calls getUserMedia. Rather than stubbing the app's
 * API, this file asks Chromium for a fake audio device and grants the microphone permission
 * (file-scoped `test.use`, so playwright.config.ts and the other specs are unchanged).
 */

test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const synth = window.speechSynthesis;
    // Silent speech that still ends the utterance, like a real engine. A stub that never
    // fires `onend` would keep the Sound_Guard closed and swallow every later knock.
    synth.speak = (u: SpeechSynthesisUtterance) => {
      setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 0);
    };
    synth.cancel = () => {};
  });
  await page.goto('./');
  await expect(page.getByRole('tab', { name: 'Spell' })).toHaveAttribute('aria-selected', 'true');
  // The hook only exists in the e2e build (VITE_KNOCK_TEST_HOOK=1).
  await page.waitForFunction(() => window.__spiritTelegraphKnockTestHook !== undefined);
});

/** One knock stamped with the app's own clock (performance.now). */
async function knock(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__spiritTelegraphKnockTestHook?.injectKnock(Math.round(performance.now()));
  });
}

async function goToYesNo(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Yes/No' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Yes/No' })).toHaveAttribute('aria-selected', 'true');
}

test('Yes/No: one knock is YES', async ({ page }) => {
  await goToYesNo(page);
  await knock(page);
  await expect(page.getByTestId('yesno-answer')).toContainText('YES', { timeout: 10_000 });
});

test('Yes/No: two knocks are NO', async ({ page }) => {
  await goToYesNo(page);
  await knock(page);
  await page.waitForTimeout(500); // well inside the settle window
  await knock(page);
  await expect(page.getByTestId('yesno-answer')).toContainText('NO', { timeout: 10_000 });
});
test('Help: 8 quick knocks raise the alarm', async ({ page }) => {
  await goToYesNo(page);
  const alarm = page.getByRole('alertdialog');
  await expect(alarm).toHaveCount(0);
  for (let i = 0; i < 8; i++) {
    await knock(page);
    await page.waitForTimeout(300); // gap well under 600 ms
  }
  await expect(alarm).toBeVisible({ timeout: 5_000 });
  await expect(alarm).toContainText('HELP NEEDED');
});

test('axe: Settings panel with knock input on has no violations', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Knock input (microphone)' }).check();
  await expect(page.getByText('Listening for knocks.')).toBeVisible({ timeout: 10_000 });
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});
