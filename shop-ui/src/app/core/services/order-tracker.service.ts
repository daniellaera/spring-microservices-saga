import { Injectable, inject } from '@angular/core';
import { MessageService } from 'primeng/api';
import { EMPTY, Subject, catchError, filter, interval, switchMap, take, takeUntil, timer } from 'rxjs';
import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';
import { OrderStreamService } from './order-stream.service';
import { OrderDto, OrderService } from './order.service';
import { whyCancelled } from '../../shared/cancellation';

const POLL_INTERVAL_MS = 2000;
// polling only stands in for the stream: it gives up on an order that stays pending
const POLL_TIMEOUT_MS = 30_000;

/**
 * Says once, on whatever page the customer is, how an order of theirs ended. The stream tells it; for an order placed
 * here it also asks, in case the stream is down.
 */
@Injectable()
export class OrderTracker {
  private orders = inject(OrderService);
  private auth = inject(AuthService);
  private messages = inject(MessageService);
  private notifications = inject(NotificationService);

  readonly settled = new Subject<OrderDto>();
  private told = new Set<number>();

  constructor() {
    inject(OrderStreamService).events.pipe(
      filter(event => event.name === 'order-update' && event.status !== 'PENDING')
    ).subscribe(({ orderId, status }) => this.fetch(orderId, status));
  }

  /** Follows an order that was just placed. */
  track(order: OrderDto): void {
    interval(POLL_INTERVAL_MS).pipe(
      takeUntil(timer(POLL_TIMEOUT_MS)),
      filter(() => this.auth.isLoggedIn()),
      switchMap(() => this.orders.getOrderById(order.id).pipe(catchError(() => EMPTY))),
      filter(current => current.status !== 'PENDING'),
      take(1)
    ).subscribe(current => this.tell({ ...current, productName: order.productName }));
  }

  // the stream only sends the id and the status
  private fetch(orderId: number, status: string): void {
    if (this.told.has(orderId)) return;
    this.orders.getOrderById(orderId).pipe(take(1), catchError(() => EMPTY))
      .subscribe(order => this.tell({ ...order, status }));
  }

  private tell(order: OrderDto): void {
    if (this.told.has(order.id)) return;
    this.told.add(order.id);
    this.settled.next(order);
    const confirmed = order.status === 'CONFIRMED';
    const title = confirmed ? 'Order confirmed' : 'Order cancelled';
    const message = confirmed
      ? `${order.productName} has been confirmed.`
      : order.cancellationReason ? whyCancelled(order)
      : `${order.productName} could not be processed. The order was cancelled.`;
    this.messages.add({ severity: confirmed ? 'success' : 'error', summary: title, detail: message, life: order.cancellationReason ? 12_000 : 6000 });
    this.notifications.add({ type: confirmed ? 'success' : 'error', title, message, orderId: order.id });
  }
}
