import { Page, expect, test } from '@playwright/test';
import { loginAsAdmin } from './support/audit';
import {
  EMPTY_ORDER_STATS, EMPTY_SAGA_STATS, NOW, ORDER_STATS, SAGA_STATS, order, placedEvent, stubDashboardApi
} from './support/dashboard';

// The admins' dashboard with its API stubbed: every block, its request, and what it does when it fails.

test.use({ timezoneId: 'Europe/Zurich', locale: 'en-GB' });

const DOWN = { status: 503, body: { message: 'unavailable' } };
const rows = (page: Page) => page.getByTestId('order-row');
const step = (page: Page, name: string) => page.locator('app-saga-flow').getByRole('button', { name });

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
  await page.clock.install({ time: NOW });
});

test('the key figures, with their change since the previous period', async ({ page }) => {
  const api = await stubDashboardApi(page);
  await page.goto('/dashboard');

  await expect(page.getByTestId('figure-revenue')).toContainText('145,801 €');
  await expect(page.getByTestId('figure-revenue')).toContainText('+20 % from the previous 30 days');
  await expect(page.getByTestId('figure-placed')).toContainText('200');
  await expect(page.getByTestId('figure-placed')).toContainText('+25 %');
  await expect(page.getByTestId('figure-rate')).toContainText('90.9 %');
  await expect(page.getByTestId('figure-rate')).toContainText('−4.1 pts');
  await expect(page.getByTestId('figure-average')).toContainText('810 €');

  // 30 whole days in the browser's zone, today included
  const [query] = api.queriesOf('/orders/stats');
  expect(Object.fromEntries(query)).toEqual({
    from: '2026-11-26T23:00:00.000Z', to: '2026-12-26T23:00:00.000Z', zone: 'Europe/Zurich'
  });
  expect(Object.fromEntries(api.queriesOf('/audit/stats')[0])).toEqual({
    from: '2026-11-26T23:00:00.000Z', to: '2026-12-26T23:00:00.000Z'
  });
});

test('a load leaves the focus and the scroll position alone', async ({ page }) => {
  await stubDashboardApi(page);
  await page.goto('/dashboard');
  await expect(rows(page)).toHaveCount(15);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => [document.activeElement?.tagName, window.scrollY])).toEqual(['BODY', 0]);
});

test('an admin and a visitor contact nobody but the shop: Stripe is for customers', async ({ page, browser, baseURL }) => {
  const visitor = await browser.newPage();
  const others: string[] = [];
  for (const tab of [page, visitor]) {
    tab.on('request', request => new URL(request.url()).origin !== new URL(baseURL!).origin && others.push(request.url()));
  }
  await stubDashboardApi(page);
  await page.goto('/dashboard');
  await expect(rows(page)).toHaveCount(15);
  await visitor.goto('/login');
  await expect(visitor.getByRole('button', { name: 'Sign in' }).last()).toBeVisible();
  await page.waitForTimeout(500);
  expect(others).toEqual([]);
});

test('nothing yet: no percentage from zero, no broken chart, and one quiet line', async ({ page }) => {
  await stubDashboardApi(page, {
    '/orders/stats': { body: EMPTY_ORDER_STATS }, '/audit/stats': { body: EMPTY_SAGA_STATS },
    '/products': { body: [{ id: 1, name: 'MacBook Pro', quantity: 20, price: 1 }] },
    '/orders': { body: { content: [], currentPage: 0, totalPages: 0, totalElements: 0, hasNext: false, hasPrevious: false } }
  });
  await page.goto('/dashboard');

  await expect(page.getByTestId('figure-revenue')).toContainText('0 €');
  await expect(page.getByTestId('figure-revenue')).toContainText('Nothing to compare with');
  await expect(page.getByTestId('figure-rate')).toContainText('–');
  await expect(page.locator('app-key-figures')).not.toContainText(/NaN|Infinity|∞|\+100/);
  await expect(page.getByTestId('all-clear')).toBeVisible();
  await expect(page.getByText('No confirmed order in this period.')).toBeVisible();
  await expect(page.getByText('No orders, last 30 days.')).toBeVisible();
});

test('needs attention: failed events, stuck orders and low stock, each with where to go', async ({ page }) => {
  await stubDashboardApi(page);
  await page.goto('/dashboard');
  const block = page.getByTestId('needs-attention');

  await expect(block).toContainText('Failed events (1)');
  await expect(block.getByRole('link', { name: 'Timeline of order 502' })).toHaveAttribute('href', '/audit/orders/502');
  await expect(block.getByRole('link', { name: 'Timeline of order 501' })).toHaveAttribute('href', '/audit/orders/501');
  await expect(block).toContainText('iPhone 17, out of stock');
  await expect(block).toContainText('Magic Keyboard, 7 left');
  await expect(block).not.toContainText('MacBook Pro');
});

test('the saga: a step filters the orders, or opens its events', async ({ page }) => {
  const api = await stubDashboardApi(page);
  await page.goto('/dashboard');

  await expect(step(page, '194 Stock reserved')).toBeVisible();
  await expect(page.locator('app-saga-flow')).toContainText('within 1.8 s, 95 % within 1 min 15 s');

  await step(page, '18 Cancelled').click();
  await expect(page).toHaveURL('/dashboard?status=CANCELLED');
  await expect.poll(() => api.queriesOf('/orders').at(-1)?.get('status')).toBe('CANCELLED');
  await step(page, '200 Order placed').click();
  await expect(page).toHaveURL('/dashboard');
  await step(page, '7 Payment refunded').click();
  await expect(page).toHaveURL('/audit?eventType=PAYMENT_REFUNDED');
  await expect.poll(() => api.queriesOf('/audit').at(-1)?.get('eventType')).toBe('PAYMENT_REFUNDED');
});

test('period, filters, sort and page are in the URL, and a reload keeps them', async ({ page }) => {
  const api = await stubDashboardApi(page);
  const last = () => Object.fromEntries(api.queriesOf('/orders').at(-1) ?? []);
  await page.goto('/dashboard');

  await page.getByRole('radio', { name: '7 days' }).check({ force: true });
  await page.getByRole('radio', { name: 'Confirmed' }).check({ force: true });
  await page.getByRole('searchbox').fill('mac');
  await expect(page).toHaveURL(/q=mac/);
  await page.getByRole('button', { name: 'Total' }).click();
  await expect(page).toHaveURL(/sort=total/);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page).toHaveURL('/dashboard?period=7d&status=CONFIRMED&q=mac&sort=total,desc&page=2');
  const expected = {
    status: 'CONFIRMED', q: 'mac', sort: 'total,desc', page: '1', size: '15',
    from: '2026-12-19T23:00:00.000Z', to: '2026-12-26T23:00:00.000Z'
  };
  await expect.poll(last).toEqual(expected);

  api.requests.length = 0;
  await page.reload();
  await expect.poll(last).toEqual(expected);
  await expect(page.getByRole('searchbox')).toHaveValue('mac');
  await expect(page.getByRole('radio', { name: '7 days' })).toBeChecked();
  await expect(page.getByRole('columnheader', { name: 'Total' })).toHaveAttribute('aria-sort', 'descending');

  // dates of its own replace the period; both days are included
  await page.getByLabel('From').fill('2026-12-01');
  await page.getByLabel('to', { exact: true }).fill('2026-12-02');
  await expect.poll(last).toMatchObject({ from: '2026-11-30T23:00:00.000Z', to: '2026-12-02T23:00:00.000Z', page: '0' });
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL('/dashboard?period=7d&sort=total,desc');
});

test('an order opens in a side panel that keeps the focus, and gives it back', async ({ page }) => {
  await stubDashboardApi(page);
  await page.goto('/dashboard');

  await page.getByRole('button', { name: 'Details of order 598' }).click();
  const panel = page.getByRole('dialog', { name: 'Order 598' });
  await expect(panel).toContainText('customer598@example.com');
  await expect(panel).toContainText('pi_598');
  await expect(panel).toContainText('1 × MacBook Pro');
  await expect(panel.getByTestId('timeline-event')).toHaveCount(4);
  await expect(page).toHaveURL('/dashboard?order=598');
  await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await panel.evaluate(node => node.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL('/dashboard');
  await expect(page.getByRole('button', { name: 'Details of order 598' })).toBeFocused();

  // a shared link opens it too
  await page.goto('/dashboard?order=597');
  await expect(page.getByRole('dialog', { name: 'Order 597' })).toContainText('customer597@example.com');
});

test('audit-trail-service down: the sales figures still show, and Retry brings the saga back', async ({ page }) => {
  const api = await stubDashboardApi(page, { '/audit/stats': DOWN });
  await page.goto('/dashboard');

  await expect(page.getByText('Could not load the saga.')).toBeVisible();
  await expect(page.getByText('Could not check failed events.')).toBeVisible();
  await expect(page.getByTestId('all-clear')).toHaveCount(0);
  await expect(page.getByTestId('figure-revenue')).toContainText('145,801 €');
  await expect(rows(page)).toHaveCount(15);

  api.answers['/audit/stats'] = { body: SAGA_STATS };
  await page.getByRole('button', { name: 'Retry: the saga' }).click();
  await expect(step(page, '200 Order placed')).toBeVisible();
  await expect(page.getByText('Could not check')).toHaveCount(0);
});

test('order-service down: its blocks say so, the saga stays; an answer of another shape is an error too', async ({ page }) => {
  await stubDashboardApi(page, { '/orders/stats': DOWN, '/orders': { body: {} }, '/products': { body: {} } });
  await page.goto('/dashboard');

  await expect(page.getByText('Could not load the sales figures.')).toBeVisible();
  await expect(page.getByText('Could not load the orders.')).toBeVisible();
  await expect(page.getByText('Could not check stuck orders and the stock.')).toBeVisible();
  await expect(step(page, '200 Order placed')).toBeVisible();
});

test('a new order: added at the top of the newest orders, announced everywhere else', async ({ page }) => {
  const api = await stubDashboardApi(page);
  let placed = false;
  const list = api.answers['/orders'] as (q: URLSearchParams) => { body: { content: object[] } };
  api.answers['/orders'] = query => {
    const { body } = list(query);
    return { body: placed && query.get('page') === '0' && !query.get('status') ? { ...body, content: [order(601, 'PENDING'), ...body.content] } : body };
  };
  await page.goto('/dashboard?status=CONFIRMED');
  await expect(rows(page)).toHaveCount(15);

  placed = true;
  api.stream = placedEvent(601);
  const notice = page.getByRole('button', { name: '1 new order' });
  await expect(notice).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('link', { name: 'Saga timeline of order 601' })).toHaveCount(0);
  await notice.click();
  await expect(page).toHaveURL('/dashboard');
  await expect(page.getByRole('link', { name: 'Saga timeline of order 601' })).toBeVisible();
  await expect(notice).toHaveCount(0);

  // the newest orders, nothing being read: no click needed
  api.stream = '';
  placed = false;
  await page.goto('/dashboard');
  await expect(rows(page)).toHaveCount(15);
  placed = true;
  api.stream = placedEvent(601);
  await expect(rows(page).first()).toContainText('601', { timeout: 10_000 });
});

test('the live indicator says when the connection is gone, and the figures are loaded again after it', async ({ page }) => {
  const api = await stubDashboardApi(page, { '/orders/stream/all': DOWN });
  await page.goto('/dashboard');
  await expect(page.getByTestId('live')).toHaveText('Reconnecting');
  const before = api.queriesOf('/orders/stats').length;
  delete api.answers['/orders/stream/all'];
  await expect.poll(() => api.queriesOf('/orders/stats').length, { timeout: 10_000 }).toBeGreaterThan(before);
});

test('the export has the filters of the table, and says when it is not complete', async ({ page }) => {
  const api = await stubDashboardApi(page);
  await page.route('**/orders/export**', route => {
    api.requests.push({ path: '/orders/export', query: new URL(route.request().url()).searchParams });
    return route.fulfill({ status: 200, contentType: 'text/csv', headers: { 'X-Export-Truncated': 'true' }, body: 'id\n1\n' });
  });
  await page.goto('/dashboard?period=today&status=CONFIRMED');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('orders.csv');
  expect(Object.fromEntries(api.queriesOf('/orders/export')[0])).toEqual({
    status: 'CONFIRMED', from: '2026-12-25T23:00:00.000Z', to: '2026-12-26T23:00:00.000Z'
  });
  await expect(page.locator('p-toast')).toContainText('Not every order is in the file');
});

test('the charts can be read with the keyboard and as a table', async ({ page }) => {
  await stubDashboardApi(page);
  await page.goto('/dashboard');
  const chart = page.getByRole('slider', { name: 'Orders per day' });
  await chart.focus();
  await page.keyboard.press('End');
  await expect(chart).toHaveAttribute('aria-valuetext', /26 Dec, so far: Confirmed 6, Pending 2, Cancelled 0/);
  await page.getByText('Revenue per day: table').click();
  await expect(page.getByRole('region', { name: 'Revenue per day' }).getByRole('row')).toHaveCount(31);
});

for (const width of [390, 768]) {
  test(`fits ${width} px: long names and amounts of seven digits do not scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const long = 'a.customer.with.a.remarkably.long.address.indeed@subdomain.of.a.long.domain.example.com';
    const name = 'Professional Studio Display with Nano-Texture Glass and Height-Adjustable Stand, 27 Inch';
    await stubDashboardApi(page, {
      '/orders/stats': { body: { ...ORDER_STATS,
        current: { ...ORDER_STATS.current, revenue: 8_765_432.1, averageOrderValue: 1_234_567.89 },
        topProducts: [{ productName: name, units: 12345, revenue: 7_654_321 }],
        stuckOrders: { count: 1, oldest: [{ id: 1, userEmail: long, totalAmount: 1_234_567.89, placedAt: '2026-12-26T15:00:00Z' }] } } },
      '/orders': { body: { currentPage: 0, totalPages: 1, totalElements: 1, hasNext: false, hasPrevious: false,
        content: [order(12345678, 'CONFIRMED', { userEmail: long, productName: name, totalAmount: 1_234_567.89, items: [] })] } }
    });
    await page.goto('/dashboard');
    await expect(rows(page)).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // an amount stays on one line
    const amount = rows(page).locator('.total');
    await expect(amount).toHaveText('1,234,567.89 €');
    expect((await amount.boundingBox())!.height).toBeLessThan(45);
  });
}
