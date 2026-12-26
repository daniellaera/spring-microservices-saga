import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { auditTime, filter, interval, map, merge, switchMap, take, timer } from 'rxjs';
import { DashboardService, OrderStats, SagaStats } from '../../core/services/dashboard.service';
import { ADMIN_STREAM, OrderStreamEvent, OrderStreamService } from '../../core/services/order-stream.service';
import { ProductDto, ProductService } from '../../core/services/product.service';
import { Block } from '../../shared/block';
import { TimeChartComponent } from '../../shared/charts/time-chart.component';
import { ChoiceComponent } from '../../shared/choice.component';
import { count, day, money, moneyCompact, moneyRounded, time, weekday } from '../../shared/format';
import { OrderDetailsComponent } from '../../shared/order-details.component';
import { PanelComponent } from '../../shared/panel.component';
import { AdminOrdersComponent } from './admin-orders.component';
import { KeyFiguresComponent } from './key-figures.component';
import { LiveIndicatorComponent } from './live-indicator.component';
import { NeedsAttentionComponent } from './needs-attention.component';
import { SagaFlowComponent } from './saga-flow.component';
import { StepKey } from './saga-layout';
import { TopProductsComponent } from './top-products.component';
import { PERIODS, Period, View, paramsOf, rangeOf, viewFrom } from './view';

// an order's events come within a second or two, on both services: one request for all of them
const SETTLE_MS = 1500;
// an order gets stuck, and a day ends, without any event
const REFRESH_MS = 60_000;

const STEP_OF_STATUS: Record<string, StepKey> = { CONFIRMED: 'confirmed', CANCELLED: 'cancelled' };
const EVENT_OF_STEP: Partial<Record<StepKey, string>> = {
  stockReserved: 'STOCK_DEDUCTED', paid: 'PAYMENT_SUCCEEDED', stockRejected: 'PAYMENT_FAILED', paymentFailed: 'PAYMENT_FAILED',
  stockReleased: 'STOCK_RESTORED', refunded: 'PAYMENT_REFUNDED'
};

/** The control room. The figures come from two services, block by block; live events only say when to ask again. */
@Component({
  selector: 'app-admin-dashboard',
  imports: [
    AdminOrdersComponent, ChoiceComponent, KeyFiguresComponent, LiveIndicatorComponent, NeedsAttentionComponent,
    OrderDetailsComponent, PanelComponent, SagaFlowComponent, TimeChartComponent, TopProductsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-dashboard.component.html',
  styleUrl: './admin-dashboard.component.scss'
})
export class AdminDashboardComponent implements OnDestroy {
  private service = inject(DashboardService);
  private productService = inject(ProductService);
  private stream = inject(OrderStreamService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private table = viewChild.required(AdminOrdersComponent);

  protected readonly view = toSignal(this.route.queryParamMap.pipe(map(viewFrom)), { requireSync: true });
  protected readonly orders = new Block<OrderStats>();
  protected readonly saga = new Block<SagaStats>();
  protected readonly products = new Block<ProductDto[]>();

  protected readonly periods = PERIODS;
  protected readonly period = computed(() => PERIODS.find(p => p.value === this.view().period)!);
  protected readonly pulse = signal<{ step: StepKey } | null>(null);
  /** goes up when the order in the side panel changes */
  protected readonly orderVersion = signal(0);

  protected readonly money = money;
  protected readonly moneyCompact = moneyCompact;
  protected readonly count = count;

  protected readonly charts = computed(() => {
    const { series = [], bucket } = this.orders.data() ?? {};
    const hourly = bucket === 'HOUR';
    const revenue = series.map(b => b.revenue);
    const best = series[revenue.indexOf(Math.max(...revenue))];
    const total = (key: 'confirmed' | 'cancelled' | 'pending') => series.reduce((sum, b) => sum + b[key], 0);
    return {
      per: hourly ? 'per hour' : 'per day',
      // the last one is not over: without a word, its lower values look like a drop
      buckets: series.map((b, i) => ({
        short: hourly ? time(b.start) : day(b.start),
        long: (hourly ? `${day(b.start)}, ${time(b.start)}` : weekday(b.start)) + (i === series.length - 1 ? ', so far' : '')
      })),
      revenue: [{ name: 'Revenue', color: 'var(--shop-accent)', values: revenue }],
      outcomes: [
        { name: 'Confirmed', color: 'var(--shop-good-mark)', values: series.map(b => b.confirmed) },
        { name: 'Pending', color: 'var(--shop-warn-mark)', values: series.map(b => b.pending) },
        { name: 'Cancelled', color: 'var(--shop-bad-mark)', values: series.map(b => b.cancelled) }
      ],
      revenueSummary: best?.revenue
        ? `Highest: ${moneyRounded(best.revenue)}, ${hourly ? time(best.start) : weekday(best.start)}.` : 'No revenue in this period.',
      outcomeSummary: `${total('confirmed')} confirmed, ${total('pending')} pending, ${total('cancelled')} cancelled.`
    };
  });

  constructor() {
    const period = computed(() => this.view().period);
    effect(() => {
      period();
      untracked(() => this.load());
    });

    this.stream.start(ADMIN_STREAM);
    this.stream.events.pipe(takeUntilDestroyed()).subscribe(event => this.receive(event));
    // at once for its status, and again when the audit trail has stored the event behind it
    this.stream.events.pipe(
      filter(event => event.orderId === this.view().order), switchMap(() => timer(0, SETTLE_MS).pipe(take(2))), takeUntilDestroyed()
    ).subscribe(() => this.orderVersion.update(v => v + 1));
    merge(
      this.stream.events.pipe(auditTime(SETTLE_MS)),
      this.stream.recovered,
      interval(REFRESH_MS).pipe(filter(() => document.visibilityState === 'visible'))
    ).pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  ngOnDestroy(): void {
    this.stream.stop();
  }

  protected load(): void {
    const { from, to } = rangeOf(this.view().period, new Date());
    this.orders.load(this.service.orderStats(from, to));
    this.saga.load(this.service.sagaStats(from, to));
    this.products.load(this.productService.getAll().pipe(map(products => {
      if (!Array.isArray(products)) throw new Error('unexpected answer');
      return products;
    })));
  }

  private receive(event: OrderStreamEvent): void {
    const step = event.name === 'order-placed' ? 'placed' : STEP_OF_STATUS[event.status];
    if (step) this.pulse.set({ step });
  }

  protected change(change: Partial<View>): void {
    this.router.navigate([], {
      relativeTo: this.route, queryParams: paramsOf(change), queryParamsHandling: 'merge',
      // the letters of a search are not steps to go back through
      replaceUrl: 'q' in change
    });
  }

  protected choosePeriod(period: string): void {
    this.change({ period: period as Period, page: 0 });
  }

  /** The table for what an order's status says; the audit trail for the rest. */
  protected openStep(step: StepKey | 'inProgress'): void {
    const eventType = EVENT_OF_STEP[step as StepKey];
    if (eventType) {
      this.router.navigate(['/audit'], { queryParams: { eventType } });
      return;
    }
    const status = ({ confirmed: 'CONFIRMED', cancelled: 'CANCELLED', inProgress: 'PENDING' } as const)[step as 'confirmed'] ?? null;
    this.change({ status, q: '', from: null, to: null, allDates: false, page: 0 });
    this.table().scrollIntoView();
  }
}
