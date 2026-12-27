import { Page, expect, test } from '@playwright/test';
import { fakeStripe, loginAsUser, stubShopApi } from './support/shop';

// The customers' page around the payment: the order on its way, the orders of before, and what happens when a part fails.
// The payment itself is in checkout.spec.ts and order-form.spec.ts.

const IPAD = { id: 3, name: 'iPad Pro', quantity: 7, price: 799.99 };
const WATCH = { id: 5, name: 'Apple Watch', quantity: 40, price: 429.99 };

const order = (id: number, status = 'CONFIRMED', values: object = {}) => ({
  id, productName: 'iPad Pro', quantity: 1, price: 799.99, totalAmount: 1229.98, status, userEmail: 'shopper@example.com',
  createdAt: '2026-12-26T12:00:00', placedAt: '2026-12-26T12:00:00Z', paymentIntentId: 'pi_secret_detail',
  items: [{ id, productName: 'iPad Pro', quantity: 1, price: 799.99, totalAmount: 799.99 },
    { id: id + 1000, productName: 'Apple Watch', quantity: 1, price: 429.99, totalAmount: 429.99 }], ...values
});

const listOf = (orders: object[], page = 0, total = orders.length) => ({
  content: orders, currentPage: page, totalPages: Math.ceil(total / 10), totalElements: total,
  hasNext: (page + 1) * 10 < total, hasPrevious: page > 0
});

/** registered after the shop's stubs, so it answers first */
async function answer(page: Page, path: string, reply: (url: URL) => { status?: number; body: unknown }): Promise<void> {
  await page.route(url => url.pathname === path, route => {
    if (!['xhr', 'fetch'].includes(route.request().resourceType()) || route.request().method() !== 'GET') return route.fallback();
    const { status = 200, body } = reply(new URL(route.request().url()));
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

const current = (page: Page) => page.getByTestId('current-order');
const myOrders = (page: Page) => page.getByTestId('my-order');

test.beforeEach(async ({ page }) => {
  await loginAsUser(page);
  await fakeStripe(page);
  await stubShopApi(page, { products: [IPAD, WATCH] });
});

test('a first visit is the products: no order list, no empty table', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'My orders' })).toHaveCount(0);
  await expect(current(page)).toHaveCount(0);
});

test('each card has its own quantity and total', async ({ page }) => {
  await page.goto('/dashboard');
  const ipad = page.getByRole('article', { name: 'iPad Pro' });
  const watch = page.getByRole('article', { name: 'Apple Watch' });
  await watch.getByLabel('Quantity').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('3');
  await expect(watch).toContainText('1289.97');
  await expect(ipad.getByLabel('Quantity')).toHaveValue('1');
  await expect(ipad.getByText('Estimated total:')).toContainText('799.99');
});

test('after paying, the order is followed at the top until it is confirmed, and can be dismissed', async ({ page }) => {
  let status = 'PENDING';
  await answer(page, '/orders/101', () => ({ body: order(101, status) }));
  await page.goto('/dashboard');
  await page.getByRole('article', { name: 'iPad Pro' }).getByRole('button', { name: 'Buy now' }).click();
  await page.getByRole('button', { name: 'Pay now' }).click();

  await expect(current(page)).toContainText('Order 101');
  await expect(current(page).locator('[aria-current=step]')).toHaveText('Checking stock and payment');
  await expect(current(page).getByRole('button', { name: /Dismiss/ })).toHaveCount(0);

  status = 'CONFIRMED';
  await expect(current(page).locator('li.done')).toHaveCount(3, { timeout: 8000 });
  await expect(page.locator('p-toast')).toContainText('Order confirmed');
  await current(page).getByRole('button', { name: 'Dismiss order 101' }).click();
  await expect(current(page)).toHaveCount(0);
});

test('an order already pending is followed too, and the live stream ends it', async ({ page }) => {
  let stream = '';
  await page.route('**/orders/stream', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: stream }));
  await answer(page, '/orders/my', () => ({ body: listOf([order(60, 'PENDING'), order(59)]) }));
  await answer(page, '/orders/60', () => ({ body: order(60, 'CANCELLED') }));
  await page.goto('/dashboard');
  await expect(current(page)).toHaveCount(1);
  await expect(current(page)).toContainText('Order 60');

  stream = `event:order-update\ndata:${JSON.stringify({ orderId: 60, status: 'CANCELLED', userEmail: 'shopper@example.com' })}\n\n`;
  await expect(current(page).locator('li.bad')).toHaveText('Cancelled', { timeout: 10_000 });
  await expect(myOrders(page).first()).toContainText('Cancelled');
});

test('a price that changed before the payment: cancelled, refunded, and the new price is on the page', async ({ page }) => {
  let status = 'PENDING';
  const cancelled = () => status === 'CANCELLED' ? { cancellationReason: 'PRICE_MISMATCH' } : {};
  await answer(page, '/orders/101', () => ({ body: order(101, status, cancelled()) }));
  await answer(page, '/products', () => ({ body: [status === 'CANCELLED' ? { ...IPAD, price: 899.99 } : IPAD] }));
  await page.goto('/dashboard');
  const ipad = page.getByRole('article', { name: 'iPad Pro' });
  await expect(ipad).toContainText('799.99');
  await ipad.getByRole('button', { name: 'Buy now' }).click();
  await page.getByRole('button', { name: 'Pay now' }).click();
  await expect(current(page)).toContainText('Order 101');

  status = 'CANCELLED';
  const why = 'The price of a product had changed by the time you paid. The order was cancelled and your payment is refunded in full.';
  await expect(current(page).getByTestId('why-cancelled')).toContainText(why, { timeout: 8000 });
  await expect(page.locator('p-toast')).toContainText(why);
  await expect(ipad).toContainText('899.99');

  await current(page).getByRole('button', { name: 'Details of order 101' }).click();
  await expect(page.getByRole('dialog', { name: 'Order 101' }).getByTestId('why-cancelled')).toContainText(why);
});

test('my orders: pages, and the details without anything of the audit trail', async ({ page }) => {
  const audit: string[] = [];
  page.on('request', request => request.url().includes('/audit') && audit.push(request.url()));
  await answer(page, '/orders/my', url => {
    const number = Number(url.searchParams.get('page'));
    return { body: listOf(Array.from({ length: number ? 2 : 10 }, (_, i) => order(50 - number * 10 - i)), number, 12) };
  });
  await answer(page, '/orders/50', () => ({ body: order(50) }));
  await page.goto('/dashboard');

  await expect(myOrders(page)).toHaveCount(10);
  await expect(page.getByText('1–10 of 12')).toBeVisible();
  await myOrders(page).first().click();
  const panel = page.getByRole('dialog', { name: 'Order 50' });
  await expect(panel).toContainText('1 × Apple Watch');
  await expect(panel).not.toContainText(/pi_secret_detail|Saga|shopper@/);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(myOrders(page).first()).toBeFocused();

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(myOrders(page)).toHaveCount(2);
  await expect(page.getByText('11–12 of 12')).toBeVisible();
  expect(audit).toEqual([]);
});

test('orders that cannot be loaded leave the products usable, and Retry brings them back; and the other way round', async ({ page }) => {
  let down = true;
  await answer(page, '/orders/my', () => down ? { status: 503, body: {} } : { body: listOf([order(50)]) });
  await page.goto('/dashboard');
  await expect(page.getByText('Could not load your orders.')).toBeVisible();
  await expect(page.getByRole('article', { name: 'iPad Pro' }).getByRole('button', { name: 'Buy now' })).toBeEnabled();
  down = false;
  await page.getByRole('button', { name: 'Retry: your orders' }).click();
  await expect(myOrders(page)).toHaveCount(1);

  await answer(page, '/products', () => ({ status: 503, body: {} }));
  await page.reload();
  await expect(page.getByText('Could not load the products.')).toBeVisible();
  await expect(myOrders(page)).toHaveCount(1);
});

for (const width of [390, 768]) {
  test(`fits ${width} px with long names and large amounts`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const name = 'Professional Studio Display with Nano-Texture Glass and Height-Adjustable Stand, 27 Inch';
    await answer(page, '/products', () => ({ body: [{ id: 1, name, quantity: 9000, price: 1234567.89 }, IPAD] }));
    await answer(page, '/orders/my', () => ({ body: listOf([order(12345678, 'PENDING', { productName: name, items: [], totalAmount: 1234567.89 })]) }));
    await page.goto('/dashboard');
    await expect(current(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
