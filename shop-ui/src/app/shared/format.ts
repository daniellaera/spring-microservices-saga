// How the shop writes amounts, dates, durations and shares: one place, used by the pipes of format.pipes.ts and by
// the charts. A missing value is a dash, never 0. Dates are in the browser's time zone.

export const NONE = '–';
const NBSP = '\u00a0';

// No separator in a four-digit amount: 6399.92, then 12,345.00. The compiler's ES2022 types don't know 'min2' yet.
const useGrouping = 'min2' as unknown as boolean;
const cents = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping });
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0, useGrouping });
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

type Maybe<T> = T | null | undefined;

const isNumber = (value: Maybe<number>): value is number => typeof value === 'number' && Number.isFinite(value);

export function money(amount: Maybe<number>): string {
  return isNumber(amount) ? `${cents.format(amount)}${NBSP}€` : NONE;
}

/** Without cents: key figures and chart labels. */
export function moneyRounded(amount: Maybe<number>): string {
  return isNumber(amount) ? `${whole.format(amount)}${NBSP}€` : NONE;
}

/** 12.3K €: axis ticks, once they reach five digits. */
export function moneyCompact(amount: Maybe<number>): string {
  return isNumber(amount) ? `${Math.abs(amount) < 10_000 ? whole.format(amount) : compact.format(amount)}${NBSP}€` : NONE;
}

export function count(value: Maybe<number>): string {
  return isNumber(value) ? whole.format(value) : NONE;
}

/** A fraction (0.934) as 93.4 %. */
export function percent(fraction: Maybe<number>, digits = 1): string {
  return isNumber(fraction) ? `${(fraction * 100).toFixed(digits)}${NBSP}%` : NONE;
}

/** 850 ms, 1.2 s, 45 s, 3 min 20 s, 2 h 5 min, 3 days. */
export function duration(seconds: Maybe<number>): string {
  if (!isNumber(seconds)) return NONE;
  if (seconds < 0.9995) return `${Math.round(seconds * 1000)}${NBSP}ms`;
  if (seconds < 9.95) return `${seconds.toFixed(1)}${NBSP}s`;
  const s = Math.round(seconds);
  if (s < 60) return `${s}${NBSP}s`;
  if (s < 3600) return `${Math.floor(s / 60)}${NBSP}min${s % 60 ? ` ${s % 60}${NBSP}s` : ''}`;
  if (s < 86_400) return `${Math.floor(s / 3600)}${NBSP}h${Math.floor(s % 3600 / 60) ? ` ${Math.floor(s % 3600 / 60)}${NBSP}min` : ''}`;
  const days = Math.floor(s / 86_400);
  return `${days}${NBSP}day${days === 1 ? '' : 's'}`;
}

type When = Maybe<string | number | Date>;

const dateFormat = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', options);
  return (when: When): string => {
    const date = when === null || when === undefined || when === '' ? null : new Date(when);
    return date && !Number.isNaN(date.getTime()) ? format.format(date) : NONE;
  };
};

/** 26 Dec, 18:40 */
export const dateTime = dateFormat({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** 26 December 2026 at 18:40 */
export const dateTimeLong = dateFormat({ day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
/** 26 Dec */
export const day = dateFormat({ day: 'numeric', month: 'short' });
/** Sat 26 Dec */
export const weekday = dateFormat({ weekday: 'short', day: 'numeric', month: 'short' });
/** 18:40 */
export const time = dateFormat({ hour: '2-digit', minute: '2-digit' });

/** When an order was placed. Before placedAt existed, createdAt (UTC, sent without an offset) was read as local time. */
export function placedAt(order: { placedAt?: string | null; createdAt?: string | null }): string | null {
  if (order.placedAt) return order.placedAt;
  if (!order.createdAt) return null;
  return /([zZ]|[+-]\d\d:\d\d)$/.test(order.createdAt) ? order.createdAt : `${order.createdAt}Z`;
}
