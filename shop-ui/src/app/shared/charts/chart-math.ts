// The arithmetic of the charts, without Angular or the DOM.

export interface Scale {
  max: number;
  ticks: number[];
}

/** Round ticks from 0 to at least max. For counts, no fractions. All zeros still get an axis. */
export function niceScale(max: number, intervals = 4, integers = false): Scale {
  const top = Number.isFinite(max) && max > 0 ? max : 1;
  const rough = top / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step0 = [1, 2, 2.5, 5, 10].map(m => m * magnitude).find(s => s >= rough * (1 - 1e-9))!;
  const step = integers ? Math.max(1, Math.ceil(step0)) : step0;
  const steps = Math.ceil(top / step - 1e-9);
  // 0.1 * 3 is 0.30000000000000004
  const ticks = Array.from({ length: steps + 1 }, (_, i) => Number((i * step).toPrecision(12)));
  return { max: ticks[steps], ticks };
}

export interface Bands {
  /** the width each bucket has, gap included */
  step: number;
  bar: number;
  center: (index: number) => number;
}

/** n equal buckets over a width, with bars of at most maxBar and at least 1 px. */
export function bands(n: number, width: number, maxBar = 24): Bands {
  const step = n > 0 ? width / n : width;
  const gap = step >= 6 ? 2 : step >= 3 ? 1 : 0;
  return { step, bar: Math.max(1, Math.min(maxBar, step - gap)), center: index => (index + 0.5) * step };
}

export function bandAt(x: number, n: number, width: number): number | null {
  if (n === 0 || width <= 0) return null;
  return Math.min(n - 1, Math.max(0, Math.floor(x / width * n)));
}

/** Which buckets get a label: evenly spaced, the last one always, none closer than spacing. */
export function labelled(n: number, step: number, spacing: number): Set<number> {
  const every = Math.max(1, Math.ceil(spacing / Math.max(step, 0.01)));
  const indexes = new Set<number>();
  for (let i = n - 1; i >= 0; i -= every) indexes.add(i);
  return indexes;
}

export interface Segment {
  series: number;
  y: number;
  height: number;
}

/**
 * A stacked bar's visible segments, the first series at the bottom, in pixels from the top of a plot this high. What
 * exists is at least 1 px high; a gap separates segments that are high enough to spare it.
 */
export function stack(values: number[], max: number, height: number, gap = 2): Segment[] {
  let bottom = height;
  return values.flatMap((value, series) => {
    if (!(value > 0)) return [];
    const full = Math.max(1, value / max * height);
    const spacer = bottom < height && full > gap + 1 ? gap : 0;
    bottom -= full;
    return [{ series, y: bottom, height: full - spacer }];
  });
}

/** A bar with its two upper corners rounded. */
export function barPath(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height);
  return `M${n(x)} ${n(y + height)}V${n(y + r)}Q${n(x)} ${n(y)} ${n(x + r)} ${n(y)}`
    + `H${n(x + width - r)}Q${n(x + width)} ${n(y)} ${n(x + width)} ${n(y + r)}V${n(y + height)}Z`;
}

export function linePath(points: [number, number][]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('');
}

export function areaPath(points: [number, number][], base: number): string {
  if (points.length === 0) return '';
  return `${linePath(points)}L${n(points[points.length - 1][0])} ${n(base)}L${n(points[0][0])} ${n(base)}Z`;
}

/** Where a tooltip starts so that it stays inside: right of the point, or left of it when there is no room. */
export function tooltipLeft(x: number, tooltipWidth: number, width: number, distance = 12): number {
  const right = x + distance;
  const left = right + tooltipWidth <= width ? right : x - distance - tooltipWidth;
  return Math.max(0, Math.min(left, width - tooltipWidth));
}

const n = (value: number) => Math.round(value * 100) / 100;
