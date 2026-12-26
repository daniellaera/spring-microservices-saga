import {
  ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Subject, auditTime, debounceTime, map, take } from 'rxjs';
import { OrderDto, OrderService, PagedResponse } from '../../core/services/order.service';
import { OrderStreamEvent, OrderStreamService } from '../../core/services/order-stream.service';
import { Block } from '../../shared/block';
import { ChoiceComponent } from '../../shared/choice.component';
import { withStatus } from '../../shared/ended-orders';
import { count, placedAt } from '../../shared/format';
import { DateTimePipe, MoneyPipe } from '../../shared/format.pipes';
import { OrderStatusComponent } from '../../shared/order-status.component';
import { PanelComponent } from '../../shared/panel.component';
import { DEFAULT_SORT, PERIODS, View, isFiltered, orderFilter } from './view';

const PAGE_SIZE = 15;
const NAVBAR_HEIGHT = 56;
const UNFILTERED: Partial<View> = { status: null, q: '', from: null, to: null, allDates: false, page: 0 };

/** The orders, filtered, sorted and paged by the server. What is shown comes from the URL, through the page. */
@Component({
  selector: 'app-admin-orders',
  imports: [
    RouterLink, ButtonModule, InputTextModule, ChoiceComponent, DateTimePipe, MoneyPipe, OrderStatusComponent, PanelComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-orders.component.html',
  styleUrl: './admin-orders.component.scss'
})
export class AdminOrdersComponent {
  private service = inject(OrderService);
  private messages = inject(MessageService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly view = input.required<View>();
  readonly changed = output<Partial<View>>();

  protected readonly orders = new Block<PagedResponse<OrderDto>>();
  protected readonly exporting = signal(false);
  /** placed since the list was loaded, and not in it: adding them would move what is being read */
  protected readonly waiting = signal<ReadonlySet<number>>(new Set());
  /** just added at the top */
  protected readonly fresh = signal<ReadonlySet<number>>(new Set());

  protected readonly searchInput$ = new Subject<string>();
  private reload$ = new Subject<void>();
  private rows = viewChild<ElementRef<HTMLElement>>('rows');
  private searchBox = viewChild<ElementRef<HTMLInputElement>>('searchBox');
  /** the search this box asked for: when it comes back through the URL, more may have been typed */
  private asked: string | null = null;
  private stream = inject(OrderStreamService);
  private askedWhileLive = false;
  private ended = new Map<number, string>();

  protected readonly statuses = [
    { value: '', label: 'All' }, { value: 'CONFIRMED', label: 'Confirmed' },
    { value: 'PENDING', label: 'Pending' }, { value: 'CANCELLED', label: 'Cancelled' }
  ];
  protected readonly filtered = computed(() => isFiltered(this.view()));
  protected readonly dates = computed(() => {
    const { from, to, allDates, period } = this.view();
    if (allDates) return 'all dates';
    if (from || to) return [from && `from ${from}`, to && `to ${to}`].filter(Boolean).join(' ');
    return PERIODS.find(p => p.value === period)!.name;
  });
  protected readonly range = computed(() => {
    const page = this.orders.data();
    if (!page?.content.length) return '';
    const first = page.currentPage * PAGE_SIZE + 1;
    return `${count(first)}–${count(first + page.content.length - 1)} of ${count(page.totalElements)}`;
  });
  // what the request depends on: opening an order's details changes the URL, but not this
  private request = computed(() => JSON.stringify([orderFilter(this.view(), new Date()), this.view().page]));

  protected readonly placedAt = placedAt;

  constructor() {
    effect(() => {
      this.request();
      untracked(() => this.load());
    });
    this.searchInput$.pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(q => this.changed.emit({ q: this.asked = q.trim(), page: 0 }));
    effect(() => {
      const { q } = this.view();
      const box = this.searchBox()?.nativeElement;
      if (!box || q === this.asked) return;
      this.asked = null;
      box.value = q;
    });
    this.reload$.pipe(auditTime(400), takeUntilDestroyed()).subscribe(() => this.load());
    this.stream.events.pipe(takeUntilDestroyed()).subscribe(event => this.receive(event));
    this.stream.recovered.pipe(takeUntilDestroyed()).subscribe(() => this.load());
    // the first list was asked for before the stream was there: an order may have ended in between
    effect(() => {
      const pending = this.orders.data()?.content.some(order => order.status === 'PENDING');
      if (pending && this.stream.state() === 'live' && !this.askedWhileLive) untracked(() => this.load());
    });
  }

  protected load(): void {
    if (this.showsNewest()) this.waiting.set(new Set());
    this.askedWhileLive = this.stream.state() === 'live';
    this.orders.load(this.service.getAllOrders(this.view().page, PAGE_SIZE, orderFilter(this.view(), new Date())).pipe(
      map(page => {
        if (!Array.isArray(page?.content)) throw new Error('unexpected answer');
        return { ...page, content: page.content.map(order => withStatus(order, this.ended)) };
      })
    ));
  }

  scrollIntoView(): void {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.host.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  }

  private receive(event: OrderStreamEvent): void {
    if (event.name === 'order-status-changed') {
      this.ended.set(event.orderId, event.status);
      this.orders.data.update(page => page && { ...page, content: page.content.map(o => withStatus(o, this.ended)) });
    } else if (event.name === 'order-placed') {
      if (this.showsNewest() && !this.isBeingRead()) {
        this.fresh.update(ids => new Set(ids).add(event.orderId));
        this.reload$.next();
      } else {
        this.waiting.update(ids => new Set(ids).add(event.orderId));
      }
    }
  }

  private showsNewest(): boolean {
    return this.view().page === 0 && this.view().sort === DEFAULT_SORT && !this.filtered();
  }

  private isBeingRead(): boolean {
    const rows = this.rows()?.nativeElement;
    return !!rows && (this.view().order !== null || rows.getBoundingClientRect().top < NAVBAR_HEIGHT
      || rows.matches(':hover') || rows.contains(document.activeElement));
  }

  protected showWaiting(): void {
    if (this.showsNewest()) {
      this.load();
    } else {
      this.changed.emit({ ...UNFILTERED, sort: DEFAULT_SORT });
    }
    this.scrollIntoView();
  }

  protected clearFilters(): void {
    this.changed.emit(UNFILTERED);
  }

  protected sortBy(field: 'createdAt' | 'total'): void {
    this.changed.emit({ sort: this.view().sort === `${field},desc` ? `${field},asc` : `${field},desc`, page: 0 });
  }

  protected sorted(field: string): 'ascending' | 'descending' | null {
    const [name, direction] = this.view().sort.split(',');
    return name === field ? direction === 'asc' ? 'ascending' : 'descending' : null;
  }

  protected products(order: OrderDto): string {
    const items = order.items?.length ? order.items : [order];
    return items.map(item => item.quantity > 1 ? `${item.quantity} × ${item.productName}` : item.productName).join(', ');
  }

  // the links and the button of a row do their own thing
  protected open(event: Event, order: OrderDto): void {
    if (!(event.target as HTMLElement).closest('a, button') && !getSelection()?.toString()) {
      this.changed.emit({ order: order.id });
    }
  }

  protected export(): void {
    this.exporting.set(true);
    this.service.exportOrders(orderFilter(this.view(), new Date())).pipe(take(1)).subscribe({
      next: ({ csv, truncated }) => {
        this.exporting.set(false);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(csv);
        link.download = 'orders.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
        if (truncated) {
          this.messages.add({
            severity: 'warn', summary: 'Not every order is in the file', life: 8000,
            detail: 'The export stops at its limit. Choose fewer days to get the rest.'
          });
        }
      },
      error: () => {
        this.exporting.set(false);
        this.messages.add({
          severity: 'error', summary: 'Could not export the orders', detail: 'Try again, or choose fewer days.', life: 5000
        });
      }
    });
  }
}
