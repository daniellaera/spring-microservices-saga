import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './support/audit';
import { order, stubDashboardApi } from './support/dashboard';
import { loginAsUser } from './support/shop';

// axe on the pages, in both themes: contrast, names, roles, and the order of headings

for (const theme of ['light', 'dark']) {
  for (const [name, path, ready] of [
    ['admin dashboard', '/dashboard', 'Top products'], ['an order in its side panel', '/dashboard?order=598', 'Open the timeline on its own page'],
    ['products', '/products', 'Product Catalog'], ['audit trail', '/audit', 'Audit Trail'], ['timeline', '/audit/orders/42', 'saga timeline']
  ]) {
    test(`${name}, ${theme}`, async ({ page }) => {
      await loginAsAdmin(page);
      await page.addInitScript(value => localStorage.setItem('theme', value), theme);
      await stubDashboardApi(page);
      await page.goto(path);
      await expect(page.getByText(ready).first()).toBeVisible();
      await page.waitForTimeout(400);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(v => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }

  test(`shop, with an order on its way and its details, ${theme}`, async ({ page }) => {
    await loginAsUser(page);
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await stubDashboardApi(page, {
      '/orders/stream': { status: 503, body: {} }, '/cart': { body: { items: [], total: 0 } },
      '/orders/my': { body: { content: [order(60, 'PENDING'), order(59)], currentPage: 0, totalPages: 1, totalElements: 2 } }
    });
    await page.goto('/dashboard');
    await expect(page.getByTestId('current-order')).toBeVisible();
    await page.waitForTimeout(400);
    const violations = async () => (await new AxeBuilder({ page }).analyze()).violations
      .map(v => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
    expect(await violations()).toEqual([]);
    await page.getByRole('button', { name: 'Details of order 60' }).click();
    await expect(page.getByRole('dialog')).toContainText('1 × MacBook Pro');
    await page.waitForTimeout(400);
    expect(await violations()).toEqual([]);
  });

  for (const path of ['/login', '/register']) {
    test(`${path}, ${theme}`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('theme', value), theme);
      await page.goto(path);
      await expect(page.getByLabel('Email')).toBeVisible();
      await page.waitForTimeout(200);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(v => `${v.impact} ${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }

  test(`command palette, ${theme}`, async ({ page }) => {
    await loginAsAdmin(page);
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await stubDashboardApi(page);
    await page.goto('/products');
    await page.getByRole('button', { name: 'Go to an order' }).click();
    await page.keyboard.type('pro');
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(v => `${v.impact} ${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
}
