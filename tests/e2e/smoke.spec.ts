import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Keyboard-only smoke tests and axe checks. Implements speak-app R13.8, R14.1 to R14.5. */

declare global {
  interface Window {
    __spoken: string[];
  }
}

test.beforeEach(async ({ page }) => {
  // Record spoken text instead of using the real speech engine.
  await page.addInitScript(() => {
    window.__spoken = [];
    const synth = window.speechSynthesis;
    synth.speak = (u: SpeechSynthesisUtterance) => {
      window.__spoken.push(u.text);
    };
    synth.cancel = () => {};
  });
  await page.goto('./');
  await expect(page.getByRole('tab', { name: 'Spell' })).toHaveAttribute('aria-selected', 'true');
});

const spoken = (page: Page) => page.evaluate(() => window.__spoken);

async function press(page: Page, ms: number): Promise<void> {
  await page.keyboard.down('Space');
  await page.waitForTimeout(ms);
  await page.keyboard.up('Space');
}

/** Sends one Morse symbol string with 100 ms dots, 300 ms dashes, 80 ms symbol gaps. */
async function sendLetter(page: Page, pattern: string): Promise<void> {
  for (const mark of pattern) {
    await press(page, mark === '.' ? 100 : 300);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(250); // letter gap: above 1.75 units, below the 4.5 unit word gap
}

async function goToTab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: /Telegraph key/ })).toBeFocused();
}

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test('Spell: HELLO then SPEAK with Space only', async ({ page }) => {
  for (const letter of ['....', '.', '.-..', '.-..', '---']) {
    await sendLetter(page, letter);
  }
  await expect(page.getByRole('region', { name: 'Message' })).toContainText('HELLO');
  await sendLetter(page, '.-.-.');
  await expect.poll(() => spoken(page)).toContain('HELLO');
});

test('Yes/No: one press is YES, two presses are NO', async ({ page }) => {
  await goToTab(page, 'Yes/No');
  await press(page, 100);
  const answer = page.getByTestId('yesno-answer');
  await expect(answer).toContainText('YES', { timeout: 10_000 });
  await expect.poll(() => spoken(page)).toContain('Yes');

  await page.getByRole('button', { name: 'New question' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // question field -> telegraph key
  await expect(page.getByRole('button', { name: /Telegraph key/ })).toBeFocused();
  await press(page, 100);
  await page.waitForTimeout(150);
  await press(page, 100);
  await expect(answer).toContainText('NO', { timeout: 10_000 });
  await expect.poll(() => spoken(page)).toContain('No');
});

test('Help: long hold opens the alarm, a 2 s hold closes it', async ({ page }) => {
  await goToTab(page, 'Yes/No');
  const alarm = page.getByRole('alertdialog');
  await page.keyboard.down('Space');
  await page.waitForTimeout(2400);
  await expect(alarm).toHaveCount(0);
  await expect(alarm).toBeVisible({ timeout: 5_000 });
  await page.keyboard.up('Space');
  await expect(alarm).toContainText('HELP NEEDED');

  await press(page, 1000); // too short to close
  await expect(alarm).toBeVisible();
  await press(page, 2300);
  await expect(alarm).toHaveCount(0);
});

test('Phrases: one Space press speaks the marked phrase', async ({ page }) => {
  await goToTab(page, 'Phrases');
  await press(page, 100);
  await expect.poll(async () => (await spoken(page)).length).toBeGreaterThan(0);
  const [phrase] = await spoken(page);
  await expect(page.getByTestId('phrase-message')).toContainText(phrase ?? '');
});

test('Tab navigation reaches every Screen and Settings', async ({ page }) => {
  const tabs = page.getByRole('tab');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Yes/No' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Phrases' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('tab', { name: 'Phrases' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'Phrases' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Close settings' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Settings' })).toHaveCount(0);
});

test.describe('axe', () => {
  test('Spell screen', async ({ page }) => {
    await expectNoViolations(page);
  });

  test('Yes/No screen', async ({ page }) => {
    await goToTab(page, 'Yes/No');
    await expectNoViolations(page);
  });

  test('Phrases screen', async ({ page }) => {
    await goToTab(page, 'Phrases');
    await expectNoViolations(page);
  });

  test('Settings panel and Help alarm', async ({ page }) => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expectNoViolations(page);
    await page.getByRole('button', { name: 'Test alarm' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expectNoViolations(page);
  });
});
