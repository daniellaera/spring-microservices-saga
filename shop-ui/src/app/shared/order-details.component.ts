import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { AuditEventDto, AuditService } from '../core/services/audit.service';
import { OrderDto, OrderService } from '../core/services/order.service';
import { Block } from './block';
import { whyCancelled } from './cancellation';
import { placedAt } from './format';
import { DateTimePipe, MoneyPipe } from './format.pipes';
import { OrderStatusComponent } from './order-status.component';
import { SagaTimelineComponent } from './saga-timeline.component';
import { SidePanelComponent } from './side-panel.component';

/** One order in a side panel. An admin also sees the customer, the payment and the saga's events. */
@Component({
  selector: 'app-order-details',
  imports: [RouterLink, ButtonModule, SidePanelComponent, MoneyPipe, DateTimePipe, OrderStatusComponent, SagaTimelineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './order-details.component.scss',
  templateUrl: './order-details.component.html'
})
export class OrderDetailsComponent {
  private orders = inject(OrderService);
  private audit = inject(AuditService);

  /** null: closed */
  readonly orderId = input.required<number | null>();
  readonly admin = input(false);
  /** another value loads the order again: its status has changed */
  readonly version = input(0);
  readonly closed = output<void>();

  protected readonly order = new Block<OrderDto>();
  protected readonly events = new Block<AuditEventDto[]>();
  protected readonly placedAt = placedAt;
  protected readonly whyCancelled = whyCancelled;

  // the block keeps the last order: it is not the one asked for until that has answered
  protected readonly shown = computed(() => {
    const order = this.order.data();
    return order?.id === this.orderId() ? order : null;
  });
  // an order from before order_items has its one product on itself
  protected readonly lines = computed(() => {
    const order = this.shown();
    if (!order) return [];
    return order.items?.length ? order.items
      : [{ productName: order.productName, quantity: order.quantity, price: order.price, totalAmount: order.totalAmount }];
  });

  // while the panel slides out there is no order any more, but still a heading
  private lastId = 0;
  protected readonly heading = computed(() => `Order ${this.lastId = this.orderId() ?? this.lastId}`);

  constructor() {
    let last: number | null = null;
    effect(() => {
      const id = this.orderId();
      this.version();
      if (id === null) return;
      untracked(() => {
        if (id !== last) this.events.data.set(null);
        last = id;
        this.order.load(this.orders.getOrderById(id));
        if (this.admin()) this.events.load(this.audit.getTimeline(id));
      });
    });
  }
}
