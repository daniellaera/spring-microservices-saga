import { count } from '../../shared/format';

const NBSP = '\u00a0';

export interface Change {
  text: string;
  icon: string;
  tone: 'good' | 'bad' | 'neutral';
}

/**
 * How a figure moved since the previous period, or null when there is nothing to compare with: a previous period
 * without a value, and a relative change from zero. For a figure where more is better.
 *
 * @param unit relative: in percent of the previous value; points: the difference of two shares
 */
export function compare(current: number | null, previous: number | null, unit: 'relative' | 'points' = 'relative'): Change | null {
  if (current === null || previous === null || (unit === 'relative' && previous <= 0)) return null;
  const change = unit === 'points' ? (current - previous) * 100 : (current - previous) / previous * 100;
  // as many digits as say something: 1.2 %, 34 %, 1240 %
  const size = Math.abs(change);
  const digits = size >= 9.95 ? 0 : 1;
  const text = `${digits ? size.toFixed(1) : count(size)}${NBSP}${unit === 'points' ? 'pts' : '%'}`;
  if (Number(size.toFixed(digits)) === 0) {
    return { text: 'No change', icon: 'pi pi-minus', tone: 'neutral' };
  }
  return change > 0
    ? { text: `+${text}`, icon: 'pi pi-arrow-up', tone: 'good' }
    : { text: `−${text}`, icon: 'pi pi-arrow-down', tone: 'bad' };
}
