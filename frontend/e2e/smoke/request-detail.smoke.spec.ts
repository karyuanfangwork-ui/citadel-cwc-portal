import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { CREDIT_ANALYST, login } from '../credit/support/auth';

// Use an existing ticket visible to the local support test actor. Never transition it.
const reference = process.env.E2E_REQUEST_REFERENCE;
test.skip(!reference, 'Set E2E_REQUEST_REFERENCE to a visible support ticket');
test.use({ trace: 'off', screenshot: 'off' });

test('request content, navigation and footer reflow without horizontal scrolling', async ({ page }) => {
  await login(page, CREDIT_ANALYST);
  await page.goto(`/request/${encodeURIComponent(reference!)}`);
  const main = page.getByRole('main');
  await expect(main.locator('[aria-current="page"]').first()).toHaveText(reference!);
  const title = main.getByRole('heading', { level: 1 });
  await expect(title).toBeVisible();
  await expect(title).not.toHaveText(/<\/?(?:a|p|strong)\b/i);
  await expect(main.getByRole('heading', { name: 'Description', exact: true })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Export PDF' })).toHaveCount(1);
  const parent = await main.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link').last().getAttribute('href');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).locator('[aria-current="page"]')).toHaveAttribute('href', parent!);
  for (const width of [1440, 1024, 720, 390, 320]) {
    await page.setViewportSize({ width, height: 680 });
    await main.evaluate(el => { el.scrollTop = 0; });
    if (width === 1440 || width === 390) {
      const { violations } = await new AxeBuilder({ page }).include('#main-content')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect.soft(violations.map(v => [v.id, v.nodes.map(n => n.target)]), `${width}px`).toEqual([]);
    }
    await expect.poll(() => main.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    if (width >= 1024) {
      const nav = page.getByRole('navigation', { name: 'Main navigation' });
      const last = nav.getByRole('link').last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport({ ratio: 0.95 });
    }
    const contact = main.getByRole('link', { name: 'Contact Support' });
    await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(contact).toBeInViewport();
    await contact.click({ trial: true, timeout: 2000 });
    if (width < 1024) {
      const trigger = page.getByRole('button', { name: 'Workflow Actions', exact: true });
      await trigger.click();
      const sheet = page.getByRole('dialog', { name: 'Workflow' });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Close workflow' })).toBeFocused();
      expect(await sheet.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.keyboard.press('Escape');
      await expect(sheet).not.toBeVisible();
      await expect(trigger).toBeFocused();
    }
  }
});
