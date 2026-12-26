import { ParamMap, Params } from '@angular/router';
import { OrderFilter } from '../../core/services/order.service';

// What the page shows, all of it in the URL: a reload or a shared link shows the same.

export type Period = 'today' | '7d' | '30d' | '90d';

export const PERIODS: { value: Period; label: string; days: number; name: string; previous: string }[] = [
  { value: 'today', label: 'Today', days: 1, name: 'today', previous: 'yesterday' },
  { value: '7d', label: '7 days', days: 7, name: 'last 7 days', previous: 'the previous 7 days' },
  { value: '30d', label: '30 days', days: 30, name: 'last 30 days', previous: 'the previous 30 days' },
  { value: '90d', label: '90 days', days: 90, name: 'last 90 days', previous: 'the previous 90 days' }
];

export const STATUSES = ['CONFIRMED', 'PENDING', 'CANCELLED'] as const;
export type OrderStatus = typeof STATUSES[number];

const SORTS = ['createdAt,desc', 'createdAt,asc', 'total,desc', 'total,asc'];
export const DEFAULT_SORT = SORTS[0];

export interface View {
  period: Period;
  status: OrderStatus | null;
  q: string;
  /** local days, both included; without them the table shows the page's period */
  from: string | null;
  to: string | null;
  allDates: boolean;
  sort: string;
  /** from 0; the URL counts from 1 */
  page: number;
  /** the order whose details are open */
  order: number | null;
}

/** Anything unknown in the URL counts as absent. */
export function viewFrom(params: ParamMap): View {
  const oneOf = <T extends string>(name: string, values: readonly T[]): T | null =>
    values.find(value => value === params.get(name)) ?? null;
  const day = (name: string) => localDay(params.get(name)) ? params.get(name) : null;
  const positive = (name: string) => /^[1-9]\d{0,8}$/.test(params.get(name) ?? '') ? Number(params.get(name)) : null;
  return {
    period: oneOf('period', PERIODS.map(p => p.value)) ?? '30d',
    status: oneOf('status', STATUSES),
    q: params.get('q')?.trim() ?? '',
    from: day('from'),
    to: day('to'),
    allDates: params.get('dates') === 'all',
    sort: oneOf('sort', SORTS) ?? DEFAULT_SORT,
    page: (positive('page') ?? 1) - 1,
    order: positive('order')
  };
}

/** The query parameters of a change; null removes one. What is the default is not in the URL. */
export function paramsOf(change: Partial<View>): Params {
  const params: Params = {};
  if ('period' in change) params['period'] = change.period === '30d' ? null : change.period;
  if ('status' in change) params['status'] = change.status;
  if ('q' in change) params['q'] = change.q || null;
  if ('from' in change) params['from'] = change.from || null;
  if ('to' in change) params['to'] = change.to || null;
  if ('allDates' in change) params['dates'] = change.allDates ? 'all' : null;
  if ('sort' in change) params['sort'] = change.sort === DEFAULT_SORT ? null : change.sort;
  if ('page' in change) params['page'] = change.page ? change.page + 1 : null;
  if ('order' in change) params['order'] = change.order;
  return params;
}

export function isFiltered(view: View): boolean {
  return !!(view.status || view.q || view.from || view.to || view.allDates);
}

export interface Range {
  from: string;
  to: string;
}

/** Whole local days, today included; the end is the start of the day after. */
export function rangeOf(period: Period, now: Date): Range {
  const { days } = PERIODS.find(p => p.value === period)!;
  return { from: midnight(now, 1 - days).toISOString(), to: midnight(now, 1).toISOString() };
}

export function orderFilter(view: View, now: Date): OrderFilter {
  const period = rangeOf(view.period, now);
  const from = localDay(view.from);
  const to = localDay(view.to);
  const custom = view.allDates || from || to;
  return {
    status: view.status ?? undefined,
    q: view.q || undefined,
    from: custom ? from?.toISOString() : period.from,
    to: custom ? to && midnight(to, 1).toISOString() || undefined : period.to,
    sort: view.sort === DEFAULT_SORT ? undefined : view.sort
  };
}

function midnight(date: Date, plusDays: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + plusDays);
}

function localDay(text: string | null): Date | null {
  const parts = text?.match(/^(20\d\d)-(\d\d)-(\d\d)$/);
  if (!parts) return null;
  const date = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  return date.getMonth() === Number(parts[2]) - 1 && date.getDate() === Number(parts[3]) ? date : null;
}
