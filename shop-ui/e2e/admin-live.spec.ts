import { expect, test } from '@playwright/test';
import { loginAsAdmin, sagaEvent } from './support/audit';
import { order, placedEvent, stubDashboardApi } from './support/dashboard';

// What happens between a request and its answer: live events and typing do not wait for either.

const changed = (id: number, status: string) =>
  `event:order-status-changed\ndata:${JSON.stringify({ orderId: id, status, userEmail: 'a@example.com' })}\n\n`;
const page0 = (content: object[]) => ({ content, currentPage: 0, totalPages: 1, totalElements: content.length, hasNext: false, hasPrevious: false });
const json = (body: object) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
});

test('an order that has ended does not go back to pending when an older answer arrives', async ({ page }) => {
  const api = await stubDashboardApi(page);
  let requests = 0;
  let answerLate = () => {};
  const late = new Promise<void>(resolve => { answerLate = resolve; });
  await page.route('**/orders?**', async route => {
    // every list was read before order 600 ended; from the second on, they arrive after its event
    if (++requests > 1) await late;
    await route.fulfill(json(page0([order(601, 'PENDING'), order(600, 'PENDING')])));
  });
  api.stream = placedEvent(601) + changed(600, 'CONFIRMED');
  await page.goto('/dashboard');
  const row = page.getByTestId('order-row').filter({ hasText: 'customer600@' });
  await expect(row).toContainText('Confirmed', { timeout: 10_000 });
  await expect.poll(() => requests, { timeout: 10_000 }).toBeGreaterThan(1);
  const answered = page.waitForResponse('**/orders?**');
  answerLate();
  await answered;
  await page.waitForTimeout(300);
  await expect(row).toContainText('Confirmed');
});

test('the open order shows the events that are stored after its status has changed', async ({ page }) => {
  const api = await stubDashboardApi(page);
  let ended = false;
  let asked = 0;
  api.answers['/audit/orders/600/timeline'] = () => {
    asked++;
    const events = [sagaEvent(1, 'ORDER_CREATED', 'order-service', '2026-12-26T12:00:00.000Z', 600)];
    return { body: ended ? [...events, sagaEvent(2, 'ORDER_CONFIRMED', 'order-service', '2026-12-26T12:00:02.000Z', 600)] : events };
  };
  await page.goto('/dashboard?order=600');
  const events = page.getByRole('dialog', { name: 'Order 600' }).getByTestId('timeline-event');
  await expect(events).toHaveCount(1);
  const before = asked;
  api.stream = changed(600, 'CONFIRMED');
  await expect.poll(() => asked, { timeout: 10_000 }).toBeGreaterThan(before);
  // the audit trail is a second behind the order
  api.stream = '';
  ended = true;
  await expect(events).toHaveCount(2);
});

test('the search keeps what is being typed while its first letters are searched', async ({ page }) => {
  await stubDashboardApi(page);
  await page.goto('/dashboard');
  const search = page.getByRole('searchbox');
  await search.pressSequentially('magic ');
  await expect(page).toHaveURL('/dashboard?q=magic');
  await search.pressSequentially('keyboard', { delay: 30 });
  await expect(page).toHaveURL('/dashboard?q=magic%20keyboard');
  await expect(search).toHaveValue('magic keyboard');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toHaveValue('');
  await page.goto('/dashboard?q=emma');
  await expect(search).toHaveValue('emma');
});
