import { count, dateTime, duration, money, moneyCompact, moneyRounded, percent, placedAt } from './format';

const plain = (text: string) => text.replaceAll('\u00a0', ' ');

describe('format', () => {
  it('writes amounts with two decimals, and separators from five digits on', () => {
    expect([0, 0.5, 799.99, 6399.92, 12345, 1234567.891].map(money).map(plain))
      .toEqual(['0.00 €', '0.50 €', '799.99 €', '6399.92 €', '12,345.00 €', '1,234,567.89 €']);
  });

  it('never breaks an amount before its currency', () => {
    expect(money(999.99)).toBe('999.99\u00a0€');
  });

  it('rounds or shortens for key figures and axes', () => {
    expect(plain(moneyRounded(48210.5))).toBe('48,211 €');
    expect([0, 9500, 12000, 1_250_000].map(moneyCompact).map(plain)).toEqual(['0 €', '9500 €', '12K €', '1.3M €']);
  });

  it('shows a dash for what is not there, never 0', () => {
    expect([money(null), count(undefined), percent(null), duration(null), dateTime(null), dateTime('no date'), money(NaN)])
      .toEqual(Array(7).fill('–'));
  });

  it('writes shares as percentages', () => {
    expect([0, 0.9345, 1].map(v => plain(percent(v)))).toEqual(['0.0 %', '93.5 %', '100.0 %']);
  });

  it('writes a duration in the units it is read in', () => {
    expect([0, 0.85, 0.9996, 1.24, 9.96, 45, 59.6, 60, 200, 3600, 7500, 86_400, 250_000].map(duration).map(plain)).toEqual([
      '0 ms', '850 ms', '1.0 s', '1.2 s', '10 s', '45 s', '1 min', '1 min', '3 min 20 s', '1 h', '2 h 5 min', '1 day', '2 days'
    ]);
  });

  it('reads createdAt as UTC when the order has no placedAt', () => {
    expect(placedAt({ createdAt: '2026-12-26T18:00:00', placedAt: '2026-12-26T18:00:00.123Z' })).toBe('2026-12-26T18:00:00.123Z');
    expect(placedAt({ createdAt: '2026-12-26T18:00:00' })).toBe('2026-12-26T18:00:00Z');
    expect(placedAt({ createdAt: '2026-12-26T18:00:00+01:00' })).toBe('2026-12-26T18:00:00+01:00');
    expect(placedAt({})).toBeNull();
  });
});
