import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './support/audit';
import { stubDashboardApi } from './support/dashboard';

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
}
