import { convertToParamMap } from '@angular/router';
import { orderFilter, paramsOf, rangeOf, viewFrom } from './view';

const view = (params: Record<string, string>) => viewFrom(convertToParamMap(params));
// local time, so that the expectations hold in any time zone the tests run in
const local = (...parts: [number, number, number, number?, number?]) => new Date(...parts as [number, number, number]).toISOString();
const NOW = new Date(2026, 11, 26, 18, 40);

describe('the page in the URL', () => {
  it('has defaults for what is absent or makes no sense', () => {
    const defaults = {
      period: '30d', status: null, q: '', from: null, to: null, allDates: false, sort: 'createdAt,desc', page: 0, order: null
    };
    expect(view({})).toEqual(defaults);
    expect(view({
      period: '5y', status: 'confirmed', from: '2026-02-30', to: 'now', dates: 'x', sort: 'userEmail,asc', page: '-3', order: '1e3'
    })).toEqual(defaults);
  });

  it('comes back from the parameters it was written to', () => {
    const written = {
      period: '7d', status: 'PENDING', q: 'mac', from: '2026-12-01', to: '2026-12-02', allDates: false,
      sort: 'total,asc', page: 4, order: 12
    } as const;
    const params = paramsOf(written);
    expect(params['page']).toBe(5);
    const strings = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null).map(([k, v]) => [k, String(v)]));
    expect(view(strings)).toEqual(written);
  });

  it('leaves defaults out', () => {
    expect(paramsOf({ period: '30d', sort: 'createdAt,desc', page: 0, q: '' }))
      .toEqual({ period: null, sort: null, page: null, q: null });
  });
});

describe('periods', () => {
  it('are whole local days, today included', () => {
    expect(rangeOf('today', NOW)).toEqual({ from: local(2026, 11, 26), to: local(2026, 11, 27) });
    expect(rangeOf('7d', NOW)).toEqual({ from: local(2026, 11, 20), to: local(2026, 11, 27) });
    expect(rangeOf('90d', NOW)).toEqual({ from: local(2026, 8, 28), to: local(2026, 11, 27) });
  });

  it('scope the table, until it has dates of its own', () => {
    expect(orderFilter(view({ period: 'today' }), NOW)).toEqual({ from: local(2026, 11, 26), to: local(2026, 11, 27) });
    // the last day is included
    expect(orderFilter(view({ from: '2026-12-01', to: '2026-12-01' }), NOW))
      .toEqual({ from: local(2026, 11, 1), to: local(2026, 11, 2) });
    expect(orderFilter(view({ from: '2026-12-01' }), NOW)).toEqual({ from: local(2026, 11, 1), to: undefined });
    expect(orderFilter(view({ dates: 'all', q: '42', status: 'CANCELLED', sort: 'total,desc' }), NOW))
      .toEqual({ q: '42', status: 'CANCELLED', sort: 'total,desc', from: undefined, to: undefined });
  });
});
