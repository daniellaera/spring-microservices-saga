import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { elementWidth } from '../element-width';
import { areaPath, bandAt, bands, barPath, labelled, linePath, niceScale, stack, tooltipLeft } from './chart-math';

export interface ChartSeries {
  name: string;
  /** a colour token: var(--shop-…) */
  color: string;
  values: number[];
}

const TOP = 10;
const BOTTOM = 26;
const TOOLTIP = 190;

/**
 * Values over time: one series as a line over a filled area, or several as stacked bars. The details of a bucket
 * come with the mouse, a finger or the arrow keys, and all of them are in the table below.
 */
@Component({
  selector: 'app-time-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './time-chart.component.html',
  styleUrl: './time-chart.component.scss'
})
export class TimeChartComponent {
  readonly kind = input.required<'area' | 'bars'>();
  /** what the chart shows, for the table and for a screen reader */
  readonly caption = input.required<string>();
  readonly summary = input.required<string>();
  /** the buckets' names: short on the axis, long in the tooltip */
  readonly buckets = input.required<{ short: string; long: string }[]>();
  readonly series = input.required<ChartSeries[]>();
  readonly format = input.required<(value: number) => string>();
  readonly axisFormat = input.required<(value: number) => string>();
  readonly integers = input(false);
  readonly height = input(210);

  protected readonly width = elementWidth();
  protected readonly active = signal<number | null>(null);

  protected readonly plotHeight = computed(() => this.height() - TOP - BOTTOM);
  protected readonly scale = computed(() => {
    const totals = this.buckets().map((_, i) => this.series().reduce((sum, s) => sum + (s.values[i] || 0), 0));
    return niceScale(Math.max(0, ...totals), 4, this.integers());
  });
  protected readonly left = computed(() =>
    Math.max(...this.scale().ticks.map(tick => this.axisFormat()(tick).length)) * 6.6 + 10);
  protected readonly plotWidth = computed(() => Math.max(0, this.width() - this.left() - 4));
  protected readonly bands = computed(() => bands(this.buckets().length, this.plotWidth()));

  protected readonly ticks = computed(() => this.scale().ticks.map(value => ({
    y: this.y(value), label: this.axisFormat()(value)
  })));
  protected readonly labels = computed(() => {
    const { step, center } = this.bands();
    const longest = Math.max(0, ...this.buckets().map(b => b.short.length));
    const shown = labelled(this.buckets().length, step, longest * 7 + 14);
    // a label is centred on its bucket, but stays inside the drawing
    const half = longest * 3.3;
    return this.buckets().flatMap((bucket, i) => shown.has(i)
      ? [{ x: Math.min(center(i), this.plotWidth() - half), text: bucket.short }] : []);
  });

  protected readonly line = computed(() => {
    const points = this.buckets().map((_, i): [number, number] =>
      [this.bands().center(i), this.y(this.series()[0].values[i] || 0)]);
    return { points, path: linePath(points), area: areaPath(points, TOP + this.plotHeight()) };
  });
  protected readonly bars = computed(() => {
    const { bar, center } = this.bands();
    return this.buckets().flatMap((_, i) => {
      const segments = stack(this.series().map(s => s.values[i] || 0), this.scale().max, this.plotHeight());
      return segments.map((segment, k) => ({
        color: this.series()[segment.series].color,
        path: barPath(center(i) - bar / 2, TOP + segment.y, bar, segment.height, k === segments.length - 1 ? 3 : 0)
      }));
    });
  });

  protected readonly details = computed(() => {
    const i = this.active();
    const bucket = i === null ? undefined : this.buckets()[i];
    if (i === null || !bucket) return null;
    return {
      title: bucket.long,
      x: this.bands().center(i),
      left: this.left() + tooltipLeft(this.bands().center(i), TOOLTIP, this.plotWidth()),
      rows: this.series().map(s => ({ name: s.name, color: s.color, value: this.format()(s.values[i] || 0) }))
    };
  });
  protected readonly spoken = computed(() => {
    const details = this.details();
    return details ? `${details.title}: ${details.rows.map(r => `${r.name} ${r.value}`).join(', ')}` : this.summary();
  });

  protected readonly top = TOP;
  protected readonly tooltipWidth = TOOLTIP;

  protected y(value: number): number {
    return TOP + (1 - value / this.scale().max) * this.plotHeight();
  }

  protected point(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.active.set(bandAt(event.clientX - box.left, this.buckets().length, box.width));
  }

  protected key(event: KeyboardEvent): void {
    const last = this.buckets().length - 1;
    const now = this.active() ?? last + 1;
    const next = ({
      ArrowLeft: now - 1, ArrowRight: this.active() === null ? last : now + 1, ArrowDown: now - 1, ArrowUp: now + 1, Home: 0, End: last
    } as Record<string, number>)[event.key];
    if (event.key === 'Escape') {
      this.active.set(null);
    } else if (next !== undefined && last >= 0) {
      event.preventDefault();
      this.active.set(Math.min(last, Math.max(0, next)));
    }
  }
}
