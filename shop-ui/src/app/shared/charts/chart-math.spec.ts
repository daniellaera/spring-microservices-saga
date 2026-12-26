import { areaPath, bandAt, bands, barPath, labelled, linePath, niceScale, stack, tooltipLeft } from './chart-math';

describe('niceScale', () => {
  it('has round ticks that reach the highest value', () => {
    expect(niceScale(9400).ticks).toEqual([0, 2500, 5000, 7500, 10000]);
    expect(niceScale(100).ticks).toEqual([0, 25, 50, 75, 100]);
    expect(niceScale(0.7).ticks).toEqual([0, 0.2, 0.4, 0.6, 0.8]);
    expect(niceScale(1_234_567.89).ticks).toEqual([0, 500_000, 1_000_000, 1_500_000]);
  });

  it('counts in whole numbers', () => {
    expect(niceScale(1, 4, true).ticks).toEqual([0, 1]);
    expect(niceScale(3, 4, true).ticks).toEqual([0, 1, 2, 3]);
    expect(niceScale(9, 4, true).ticks).toEqual([0, 3, 6, 9]);
  });

  it('still has an axis for all zeros and for nonsense', () => {
    for (const max of [0, -5, NaN, Infinity]) expect(niceScale(max).max).toBe(1);
  });

  it('always reaches the maximum', () => {
    for (let max = 0.01; max < 1e7; max *= 1.37) {
      const { ticks, max: top } = niceScale(max);
      expect(top).toBeGreaterThanOrEqual(max * (1 - 1e-9));
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });
});

describe('bands', () => {
  it('keeps bars thin, apart, and visible', () => {
    expect(bands(1, 600)).toMatchObject({ step: 600, bar: 24 });
    expect(bands(1, 600).center(0)).toBe(300);
    expect(bands(90, 300).bar).toBeCloseTo(300 / 90 - 1);
    expect(bands(400, 300).bar).toBe(1);
    expect(bands(0, 300).step).toBe(300);
  });

  it('finds the bucket under the pointer, and stays inside', () => {
    expect([-5, 0, 99, 100, 299, 400].map(x => bandAt(x, 3, 300))).toEqual([0, 0, 0, 1, 2, 2]);
    expect(bandAt(10, 0, 300)).toBeNull();
  });

  it('labels the last bucket, and none too close', () => {
    expect([...labelled(7, 100, 60)]).toEqual([6, 5, 4, 3, 2, 1, 0]);
    expect([...labelled(30, 20, 60)].slice(0, 3)).toEqual([29, 26, 23]);
    expect(labelled(0, 100, 60).size).toBe(0);
  });
});

describe('stack', () => {
  it('piles up from the bottom, with a gap between', () => {
    expect(stack([50, 0, 25], 100, 200)).toEqual([
      { series: 0, y: 100, height: 100 }, { series: 2, y: 50, height: 48 }
    ]);
  });

  it('shows 1 of 100,000 as a pixel, and nothing for zero', () => {
    expect(stack([1], 100_000, 200)).toEqual([{ series: 0, y: 199, height: 1 }]);
    expect(stack([0, 0, 0], 1, 200)).toEqual([]);
  });
});

describe('paths and tooltip', () => {
  it('draws', () => {
    expect(linePath([[0, 10], [5, 20.123]])).toBe('M0 10L5 20.12');
    expect(areaPath([[0, 10], [5, 20]], 50)).toBe('M0 10L5 20L5 50L0 50Z');
    expect(areaPath([], 50)).toBe('');
    // a bar lower than its corner radius
    expect(barPath(0, 9, 10, 1, 4)).toBe('M0 10V10Q0 9 1 9H9Q10 9 10 10V10Z');
  });

  it('keeps the tooltip inside', () => {
    expect(tooltipLeft(10, 100, 400)).toBe(22);
    expect(tooltipLeft(390, 100, 400)).toBe(278);
    expect(tooltipLeft(60, 100, 120)).toBe(0);
  });
});
