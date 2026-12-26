import { SagaStats } from '../../core/services/dashboard.service';
import { NARROW, sagaLayout, thickness } from './saga-layout';

const stats = (steps: Partial<SagaStats['steps']> = {}, branches: Partial<SagaStats['branches']> = {}): SagaStats => ({
  from: '', to: '', inProgress: 0, duration: { orders: 0, medianSeconds: null, p95Seconds: null },
  stockData: { missing: 0, completeFrom: null }, incidents: { count: 0, latest: [] },
  steps: { placed: 0, stockReserved: 0, paid: 0, confirmed: 0, ...steps },
  branches: { stockRejected: 0, paymentFailed: 0, stockReleased: 0, refunded: 0, cancelled: 0, ...branches }
});

describe('the saga drawing', () => {
  it('is as wide as there are orders, and one order is never invisible', () => {
    expect(thickness(100, 100)).toBe(52);
    expect(thickness(50, 100)).toBe(26);
    expect(thickness(1, 1_000_000)).toBe(2);
    expect(thickness(0, 100)).toBe(0);
    expect(thickness(0, 0)).toBe(0);
    // more orders at a step than placed cannot be, and does not break the drawing
    expect(thickness(300, 100)).toBe(52);
  });

  it('has every step and every way, in both directions, also without orders', () => {
    for (const width of [326, 1200]) {
      const layout = sagaLayout(stats(), width);
      expect(layout.steps.map(s => s.key).sort()).toEqual([
        'cancelled', 'confirmed', 'paid', 'paymentFailed', 'placed', 'refunded', 'stockRejected', 'stockReleased', 'stockReserved'
      ]);
      expect(layout.lines).toHaveLength(7);
      expect(layout.lines.every(line => line.width === 0 && !line.path.includes('NaN'))).toBe(true);
    }
  });

  it('runs left to right, and top to bottom on a phone', () => {
    const placed = (width: number, axis: 'x' | 'y') => ['placed', 'stockReserved', 'paid', 'confirmed']
      .map(key => sagaLayout(stats(), width).steps.find(s => s.key === key)![axis]);
    expect(placed(1200, 'x')).toEqual([0, 400, 800, 1200]);
    const down = placed(NARROW - 1, 'y');
    expect(down).toEqual([...down].sort((a, b) => a - b));
    expect(new Set(placed(NARROW - 1, 'x')).size).toBe(1);
  });

  it('takes the failed orders back: both branches together at the end of the lane', () => {
    const { lines } = sagaLayout(stats(
      { placed: 100, stockReserved: 90, paid: 70, confirmed: 70 }, { stockRejected: 10, paymentFailed: 20, cancelled: 30 }
    ), 1200);
    const back = lines.filter(line => line.kind === 'back').map(line => line.width);
    expect(back.map(width => Math.round(width * 10) / 10)).toEqual([5.2, 10.4, 10.4, 15.6]);
  });
});
