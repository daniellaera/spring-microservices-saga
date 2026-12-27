import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { OrderDto } from '../../core/services/order.service';
import { whyCancelled } from '../../shared/cancellation';
import { placedAt } from '../../shared/format';
import { DateTimePipe, MoneyPipe } from '../../shared/format.pipes';
import { productsOf } from './orders-in-view';

const SLOW_AFTER_MS = 5 * 60_000;

/** An order on its way. The API tells a customer that it is pending and how it ended, nothing between: neither do we. */
@Component({
  selector: 'app-current-order',
  imports: [ButtonModule, MoneyPipe, DateTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './current-order.component.scss',
  template: `
    <section [attr.aria-label]="'Order ' + order().id" data-testid="current-order">
      <header>
        <h2>Order {{ order().id }}</h2>
        <span class="what">{{ products() }}, <span class="num">{{ order().totalAmount | money }}</span></span>
        <span class="tools">
          <p-button label="Details" size="small" [text]="true" [ariaLabel]="'Details of order ' + order().id" (onClick)="details.emit()" />
          @if (ended()) {
            <p-button label="Dismiss" size="small" [text]="true" severity="secondary" [ariaLabel]="'Dismiss order ' + order().id"
                      (onClick)="dismissed.emit()" />
          }
        </span>
      </header>
      <div role="status"><ol>
        <li class="done"><i class="pi pi-check" aria-hidden="true"></i>
          <span>Placed <small class="num">{{ placedAt(order()) | dateTime }}</small></span></li>
        <li [class.done]="ended()" [class.now]="!ended()" [attr.aria-current]="ended() ? null : 'step'">
          <i class="pi" [class.pi-check]="ended()" aria-hidden="true"></i>
          <span>{{ ended() ? 'Stock and payment checked' : 'Checking stock and payment' }}</span></li>
        <li [class.done]="confirmed()" [class.bad]="ended() && !confirmed()">
          <i class="pi" [class.pi-check]="confirmed()" [class.pi-times]="ended() && !confirmed()" aria-hidden="true"></i>
          <span>{{ ended() && !confirmed() ? 'Cancelled' : 'Confirmed' }}</span></li>
      </ol></div>
      @if (slow()) {
        <p>This is taking longer than usual. The result will show here as soon as it is known.</p>
      }
      @if (ended() && !confirmed()) {
        <p data-testid="why-cancelled">{{ whyCancelled(order()) }}</p>
      }
    </section>
  `
})
export class CurrentOrderComponent {
  readonly order = input.required<OrderDto>();
  readonly details = output<void>();
  readonly dismissed = output<void>();

  protected readonly placedAt = placedAt;
  protected readonly whyCancelled = whyCancelled;
  protected readonly products = computed(() => productsOf(this.order()));
  protected readonly ended = computed(() => this.order().status !== 'PENDING');
  protected readonly confirmed = computed(() => this.order().status === 'CONFIRMED');
  // an order normally ends within seconds, and within two minutes when the payment has to be tried again
  protected readonly slow = computed(() =>
    !this.ended() && Date.now() - new Date(placedAt(this.order()) ?? Date.now()).getTime() > SLOW_AFTER_MS);
}
