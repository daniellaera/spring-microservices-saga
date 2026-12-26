import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TimeChartComponent } from './time-chart.component';

describe('TimeChartComponent', () => {
  let fixture: ComponentFixture<TimeChartComponent>;
  const root = () => fixture.nativeElement as HTMLElement;
  const slider = () => root().querySelector<HTMLElement>('[role=slider]')!;

  beforeEach(() => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600));
  afterEach(() => vi.restoreAllMocks());

  async function draw(kind: 'area' | 'bars', ...series: number[][]) {
    fixture = TestBed.createComponent(TimeChartComponent);
    const inputs = {
      kind, caption: 'Orders per day', summary: 'the summary',
      buckets: series[0].map((_, i) => ({ short: `d${i}`, long: `Day ${i}` })),
      series: series.map((values, i) => ({ name: `S${i}`, color: 'var(--x)', values })),
      format: (v: number) => `${v} pcs`, axisFormat: String
    };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root().innerHTML).not.toMatch(/NaN|Infinity|undefined/);
  }

  async function press(key: string) {
    slider().dispatchEvent(new KeyboardEvent('keydown', { key }));
    fixture.detectChanges();
    return slider().getAttribute('aria-valuetext');
  }

  it.each([['no point', []], ['one point', [5]], ['only zeros', [0, 0, 0]], ['an outlier', [1, 1, 5_000_000]]])(
    'draws %s, as a line and as bars', async (_, values) => {
      await draw('area', values);
      await draw('bars', values, values);
      expect(root().querySelectorAll('tbody tr')).toHaveLength(values.length);
    });

  it('stacks what is there, and draws nothing for zero', async () => {
    await draw('bars', [2, 0], [1, 0], [0, 4]);
    expect(root().querySelectorAll('g path')).toHaveLength(3);
    expect(root().querySelectorAll('.legend li')).toHaveLength(3);
  });

  it('goes through the buckets with the arrow keys, and reads them out', async () => {
    await draw('bars', [2, 3, 4], [0, 1, 0]);
    expect(slider().getAttribute('aria-valuetext')).toBe('the summary');
    expect(await press('ArrowLeft')).toBe('Day 2: S0 4 pcs, S1 0 pcs');
    expect(await press('ArrowLeft')).toBe('Day 1: S0 3 pcs, S1 1 pcs');
    expect(await press('Home')).toBe('Day 0: S0 2 pcs, S1 0 pcs');
    expect(await press('ArrowLeft')).toBe('Day 0: S0 2 pcs, S1 0 pcs');
    expect(await press('End')).toBe('Day 2: S0 4 pcs, S1 0 pcs');
    expect(root().querySelector('.tooltip')?.textContent).toContain('Day 2');
    expect(await press('Escape')).toBe('the summary');
    expect(root().querySelector('.tooltip')).toBeNull();
  });

  it('shows the bucket under the finger', async () => {
    await draw('area', [1, 2, 3, 4]);
    vi.spyOn(slider(), 'getBoundingClientRect').mockReturnValue({ left: 100, width: 400 } as DOMRect);
    slider().dispatchEvent(new MouseEvent('pointerdown', { clientX: 250 }));
    fixture.detectChanges();
    expect(slider().getAttribute('aria-valuetext')).toBe('Day 1: S0 2 pcs');
  });
});
