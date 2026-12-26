import { Page, Route } from '@playwright/test';
import { sagaEvent } from './audit';

// The admin dashboard's API stubbed in the browser: order-service's and audit-trail-service's figures, the orders,
// the products and the live stream. Every request is recorded.

export const NOW = new Date('2026-12-26T18:40:00+01:00');

const figures = (values: object) => ({
  from: '2026-11-26T23:00:00Z', to: '2026-12-26T17:40:00Z', placed: 0, confirmed: 0, cancelled: 0, pending: 0, revenue: 0,
  confirmationRate: null, averageOrderValue: null, confirmedWithoutAmount: 0, ...values
});

export const ORDER_STATS = {
  zone: 'Europe/Zurich', bucket: 'DAY',
  current: figures({ placed: 200, confirmed: 180, cancelled: 18, pending: 2, revenue: 145800.5, confirmationRate: 180 / 198, averageOrderValue: 810.0027 }),
  previous: figures({ placed: 160, confirmed: 152, cancelled: 8, revenue: 121500, confirmationRate: 0.95, averageOrderValue: 799.34 }),
  series: Array.from({ length: 30 }, (_, i) => ({
    start: new Date(Date.UTC(2026, 10, 26 + i, 23)).toISOString(), revenue: i * 300, confirmed: 6, cancelled: i % 5 ? 0 : 3, pending: i === 29 ? 2 : 0
  })),
  topProducts: [{ productName: 'MacBook Pro', units: 70, revenue: 90999.3 }, { productName: 'iPhone 17', units: 40, revenue: 39999.6 }],
  stuckOrders: { count: 1, oldest: [{ id: 501, userEmail: 'stuck@example.com', totalAmount: 249.99, placedAt: '2026-12-26T15:00:00Z' }] }
};

export const EMPTY_ORDER_STATS = {
  ...ORDER_STATS, current: figures({}), previous: figures({}), topProducts: [], stuckOrders: { count: 0, oldest: [] },
  series: ORDER_STATS.series.map(({ start }) => ({ start, revenue: 0, confirmed: 0, cancelled: 0, pending: 0 }))
};

export const SAGA_STATS = {
  from: '2026-11-26T23:00:00Z', to: '2026-12-26T17:40:00Z',
  steps: { placed: 200, stockReserved: 194, paid: 180, confirmed: 180 },
  branches: { stockRejected: 6, paymentFailed: 12, stockReleased: 12, refunded: 7, cancelled: 18 },
  inProgress: 2, duration: { orders: 198, medianSeconds: 1.84, p95Seconds: 75 },
  stockData: { missing: 0, completeFrom: '2026-10-25T10:00:00Z' },
  incidents: { count: 1, latest: [{ eventId: 9, eventType: 'PAYMENT_REFUND_FAILED', orderId: 502, recordedAt: '2026-12-26T10:00:00Z' }] }
};

export const EMPTY_SAGA_STATS = {
  ...SAGA_STATS, steps: { placed: 0, stockReserved: 0, paid: 0, confirmed: 0 },
  branches: { stockRejected: 0, paymentFailed: 0, stockReleased: 0, refunded: 0, cancelled: 0 },
  inProgress: 0, duration: { orders: 0, medianSeconds: null, p95Seconds: null }, incidents: { count: 0, latest: [] }
};

export const order = (id: number, status = 'CONFIRMED', values: object = {}) => ({
  id, productName: 'MacBook Pro', quantity: 1, price: 1299.99, totalAmount: 1299.99, status, userEmail: `customer${id}@example.com`,
  createdAt: '2026-12-26T12:00:00', placedAt: '2026-12-26T12:00:00Z', paymentIntentId: `pi_${id}`,
  items: [{ id, productName: 'MacBook Pro', quantity: 1, price: 1299.99, totalAmount: 1299.99 }], ...values
});

type Answer = { status?: number; body: unknown };
/** the answer for a path, or a function of its query; replace one while the page is open */
export type Answers = Record<string, Answer | ((query: URLSearchParams) => Answer)>;

export interface DashboardApi {
  answers: Answers;
  requests: { path: string; query: URLSearchParams }[];
  /** what the next connections to the live stream are sent, before they are cut */
  stream: string;
  queriesOf: (path: string) => URLSearchParams[];
}

export async function stubDashboardApi(page: Page, answers: Answers = {}): Promise<DashboardApi> {
  const list = Array.from({ length: 15 }, (_, i) => order(600 - i, i === 0 ? 'PENDING' : i === 3 ? 'CANCELLED' : 'CONFIRMED'));
  const api: DashboardApi = {
    requests: [], stream: '', queriesOf: path => api.requests.filter(r => r.path === path).map(r => r.query),
    answers: {
      '/orders/stats': { body: ORDER_STATS },
      '/audit/stats': { body: SAGA_STATS },
      '/products': { body: [
        { id: 1, name: 'MacBook Pro', quantity: 20, price: 1299.99 }, { id: 2, name: 'iPhone 17', quantity: 0, price: 999.99 },
        { id: 3, name: 'Magic Keyboard', quantity: 7, price: 199.99 }
      ] },
      '/orders': query => ({ body: {
        content: list, currentPage: Number(query.get('page')), totalPages: 14, totalElements: 200,
        hasNext: true, hasPrevious: query.get('page') !== '0'
      } }),
      ...answers
    }
  };
  await page.route('**/*', async (route: Route) => {
    const request = route.request();
    if (!['xhr', 'fetch'].includes(request.resourceType())) return route.fallback();
    const { pathname: path, searchParams: query } = new URL(request.url());
    api.requests.push({ path, query });
    if (path === '/orders/stream/all' && !api.answers[path]) {
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: `:heartbeat\n\n${api.stream}` });
    }
    const id = path.match(/^\/orders\/(\d+)$/)?.[1];
    const timeline = path.match(/^\/audit\/orders\/(\d+)\/timeline$/)?.[1];
    const configured = api.answers[path];
    const answer = typeof configured === 'function' ? configured(query) : configured
      ?? (id ? { body: list.find(o => o.id === Number(id)) ?? order(Number(id)) } : undefined)
      ?? (timeline ? { body: [
        sagaEvent(1, 'ORDER_CREATED', 'order-service', '2026-12-26T12:00:00.000Z', Number(timeline)),
        sagaEvent(2, 'STOCK_DEDUCTED', 'inventory-service', '2026-12-26T12:00:00.400Z', Number(timeline)),
        sagaEvent(3, 'PAYMENT_SUCCEEDED', 'payment-service', '2026-12-26T12:00:01.500Z', Number(timeline)),
        sagaEvent(4, 'ORDER_CONFIRMED', 'order-service', '2026-12-26T12:00:01.800Z', Number(timeline))
      ] } : { status: 404, body: {} });
    return route.fulfill({ status: answer.status ?? 200, contentType: 'application/json', body: JSON.stringify(answer.body) });
  });
  return api;
}

export const placedEvent = (id: number) =>
  `event:order-placed\ndata:${JSON.stringify({ orderId: id, status: 'PENDING', userEmail: 'new@example.com', totalAmount: 1, placedAt: NOW })}\n\n`;
