import { Page, expect, test } from '@playwright/test';
import { loginAsAdmin } from './support/audit';
import { stubDashboardApi } from './support/dashboard';
import { loginAsUser } from './support/shop';

// What an admin does next to reading the dashboard: jump somewhere, restock, add a product.

const box = (page: Page) => page.getByRole('combobox', { name: 'Go to an order, a product or a page' });
const selected = (page: Page) => page.getByRole('option', { selected: true });

async function openPalette(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k');
  await expect(box(page)).toBeFocused();
}

/** answers the changes, and records them */
async function recordChanges(page: Page, status = 200): Promise<{ method: string; path: string; body: unknown }[]> {
  const changes: { method: string; path: string; body: unknown }[] = [];
  await page.route('**/products**', route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fallback();
    changes.push({ method: request.method(), path: new URL(request.url()).pathname, body: request.postDataJSON() });
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ message: 'no' }) });
  });
  return changes;
}

test.describe('the command palette', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    await stubDashboardApi(page);
  });

  test('goes to an order, a product, a page and a search, with the keyboard only', async ({ page }) => {
    await page.goto('/dashboard?period=7d');
    await expect(page.getByTestId('order-row')).toHaveCount(15);

    await openPalette(page);
    await page.keyboard.type('598');
    await expect(selected(page)).toContainText('Order 598');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/dashboard?period=7d&order=598');
    await expect(page.getByRole('dialog', { name: 'Order 598' })).toContainText('customer598@example.com');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await openPalette(page);
    await page.keyboard.type('magic');
    await expect(selected(page)).toContainText('Magic Keyboard');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/products?product=3');
    await expect(page.locator('tr.pointed')).toContainText('Magic Keyboard');

    await openPalette(page);
    await expect(page.getByRole('option')).toHaveCount(3);
    await page.keyboard.press('ArrowUp');
    await expect(selected(page)).toContainText('Audit trail');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/audit');

    await openPalette(page);
    await page.keyboard.type('emma@');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/dashboard?q=emma@&dates=all');
  });

  test('opens from the navbar, Escape closes it and gives the focus back', async ({ page }) => {
    await page.goto('/products');
    const button = page.getByRole('button', { name: 'Go to an order, a product or a page' });
    await button.click();
    await expect(box(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(box(page)).toHaveCount(0);
    await expect(button).toBeFocused();
  });
});

test('a customer has no palette', async ({ page }) => {
  await loginAsUser(page);
  await stubDashboardApi(page, { '/orders/stream': { status: 503, body: {} } });
  await page.goto('/dashboard');
  await expect(page.getByRole('article')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForTimeout(300);
  await expect(box(page)).toHaveCount(0);
});

test('low stock is restocked from the dashboard, and the list is loaded again', async ({ page }) => {
  await loginAsAdmin(page);
  const api = await stubDashboardApi(page);
  const changes = await recordChanges(page);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Restock Magic Keyboard' }).click();
  const units = page.getByLabel('Units to add to Magic Keyboard');
  await expect(units).toBeFocused();
  await units.fill('0');
  await page.keyboard.press('Enter');
  expect(changes).toEqual([]);
  await units.fill('25');
  const before = api.queriesOf('/products').length;
  await page.keyboard.press('Enter');

  await expect(page.locator('p-toast')).toContainText('25 added to Magic Keyboard');
  expect(changes).toEqual([{ method: 'PUT', path: '/products/3/restock', body: { quantity: 25 } }]);
  await expect.poll(() => api.queriesOf('/products').length).toBe(before + 1);
});

test('the products page: restock that fails keeps the form, and a product is added', async ({ page }) => {
  await loginAsAdmin(page);
  await stubDashboardApi(page);
  let changes = await recordChanges(page, 503);
  await page.goto('/products');
  const row = page.getByTestId('product-row').filter({ hasText: 'iPhone 17' });
  await expect(row).toContainText('Out of stock');
  await row.getByRole('button', { name: 'Restock iPhone 17' }).click();
  await row.getByRole('button', { name: 'Add' }).click();
  await expect(page.locator('p-toast')).toContainText('Could not restock iPhone 17');
  await expect(row.getByLabel('Units to add to iPhone 17')).toBeVisible();
  expect(changes).toHaveLength(1);

  changes = await recordChanges(page);
  await page.getByRole('button', { name: 'Add product' }).click();
  await page.getByLabel('Product name').fill(' Desk Lamp ');
  await page.getByRole('dialog').getByRole('button', { name: 'Add product' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(changes).toEqual([{ method: 'POST', path: '/products', body: { name: 'Desk Lamp', quantity: 10, price: 0 } }]);
});

for (const path of ['/products', '/audit', '/audit/orders/42']) {
  test(`${path} fits 390 px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAsAdmin(page);
    await page.goto(path);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('main *')]
      .filter(e => e.scrollWidth > e.clientWidth + 1 && ['auto', 'scroll', 'visible'].includes(getComputedStyle(e).overflowX)
        && getComputedStyle(e).display !== 'inline' && e.getBoundingClientRect().right > 390).map(e => e.tagName))).toEqual([]);
  });
}
