import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Axe and keyboard checks for speak-fixes. Implements speak-fixes R5.1, R5.4, R5.8, R5.9, R5.10. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const synth = window.speechSynthesis;
    synth.speak = () => {};
    synth.cancel = () => {};
  });
  await page.goto('./');
  await expect(page.getByRole('tab', { name: 'Spell' })).toHaveAttribute('aria-selected', 'true');
});

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

async function press(page: Page, ms: number): Promise<void> {
  await page.keyboard.down('Space');
  await page.waitForTimeout(ms);
  await page.keyboard.up('Space');
}

const calibrateButton = (page: Page) => page.getByRole('button', { name: 'Calibrate my speed' });

test('axe: Spell screen has no violations', async ({ page }) => {
  await expectNoViolations(page);
});

test('axe: Settings panel has no violations', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expectNoViolations(page);
});

test('axe: Calibration view has no violations', async ({ page }) => {
  await calibrateButton(page).first().click();
  await expect(page.getByText('Presses received: 0 / 5')).toBeVisible();
  await expectNoViolations(page);
});

test('Tab order: Telegraph_Key, Calibrate_Button, Suggestion_List', async ({ page }) => {
  const key = page.getByRole('button', { name: /Telegraph key/ });
  await expect(key).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(calibrateButton(page)).toBeFocused();

  // The Suggestion_List is not a tab stop; it must follow the Calibrate_Button in the DOM.
  const order = await page.evaluate(() => {
    const keyEl = [...document.querySelectorAll('button')].find((b) =>
      /Telegraph key/.test(b.textContent ?? ''),
    );
    const calEl = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Calibrate my speed',
    );
    const listEl = document.querySelector('.suggestion-area');
    if (!keyEl || !calEl || !listEl) return null;
    const before = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { keyThenCal: before(keyEl, calEl), calThenList: before(calEl, listEl) };
  });
  expect(order).toEqual({ keyThenCal: true, calThenList: true });
});

test('keyboard-only calibration with Space completes', async ({ page }) => {
  await page.keyboard.press('Tab');
  await expect(calibrateButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Presses received: 0 / 5')).toBeVisible();
  await expect(page.getByRole('button', { name: /Telegraph key/ })).toBeFocused();

  for (let i = 0; i < 5; i++) {
    await press(page, 150);
    await page.waitForTimeout(150);
  }
  await expect(page.getByRole('status').filter({ hasText: /Your dot is \d+ ms/ })).toBeVisible();
  // The view closes by itself and focus returns to the button that opened it.
  await expect(page.getByText('Presses received: 5 / 5')).toHaveCount(0, { timeout: 6_000 });
  await expect(calibrateButton(page)).toBeFocused();
});
