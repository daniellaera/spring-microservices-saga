import { compare } from './compare';

const text = (...args: Parameters<typeof compare>) => compare(...args)?.text.replace('\u00a0', ' ') ?? null;

describe('compare', () => {
  it('is relative to the previous period', () => {
    expect(text(112.4, 100)).toBe('+12 %');
    expect(text(104.24, 100)).toBe('+4.2 %');
    expect(text(50, 100)).toBe('−50 %');
    // of 480 / 542 and 304 / 340; already rounded to four digits they gave 0.8
    expect(compare(480 / 542, 304 / 340, 'points')?.text).toBe('−0.9\u00a0pts');
    expect(text(1_234_600, 100)).toBe('+1,234,500 %');
    expect(text(0, 100)).toBe('−100 %');
    expect(text(100, 100)).toBe('No change');
    expect(text(100.01, 100)).toBe('No change');
  });

  it('says nothing without a previous value: no +∞ %, no +100 % from zero', () => {
    expect(text(500, 0)).toBeNull();
    expect(text(0, 0)).toBeNull();
    expect(text(500, null)).toBeNull();
    expect(text(null, 500)).toBeNull();
  });

  it('gives the difference of two rates in points, from zero too', () => {
    expect(text(0.9, 0.925, 'points')).toBe('−2.5 pts');
    expect(text(0.9, 0, 'points')).toBe('+90 pts');
  });

  it('colours by meaning', () => {
    expect([compare(2, 1), compare(1, 2), compare(1, 1)].map(c => c?.tone)).toEqual(['good', 'bad', 'neutral']);
  });
});
