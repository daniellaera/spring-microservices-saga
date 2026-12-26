import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { OrderDto, PagedResponse } from '../../core/services/order.service';
import { placedAt } from '../../shared/format';
import { DateTimePipe, MoneyPipe } from '../../shared/format.pipes';
import { OrderStatusComponent } from '../../shared/order-status.component';
import { productsOf } from './orders-in-view';

/** The customer's orders, one line each, two on a phone. A line opens the details. */
@Component({
  selector: 'app-my-orders',
  imports: [ButtonModule, MoneyPipe, DateTimePipe, OrderStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './my-orders.component.scss',
  template: `
    <ul [class.reloading]="loading()">
      @for (order of page().content; track order.id) {
        <li>
          <button type="button" (click)="opened.emit(order.id)" data-testid="my-order">
            <span class="products">{{ productsOf(order) }}</span>
            <span class="when"><span class="num">Order {{ order.id }}</span>,
              <span class="num">{{ placedAt(order) | dateTime }}</span></span>
            <span class="total num">{{ order.totalAmount | money }}</span>
            <app-order-status [status]="order.status" />
            <i class="pi pi-chevron-right" aria-hidden="true"></i>
          </button>
        </li>
      }
    </ul>
    @if (page().totalPages > 1) {
      <nav aria-label="Pages of orders">
        <span class="num">{{ range() }}</span>
        <p-button icon="pi pi-chevron-left" [text]="true" severity="secondary" ariaLabel="Previous page"
                  [disabled]="!page().hasPrevious" (onClick)="turned.emit(page().currentPage - 1)" />
        <p-button icon="pi pi-chevron-right" [text]="true" severity="secondary" ariaLabel="Next page"
                  [disabled]="!page().hasNext" (onClick)="turned.emit(page().currentPage + 1)" />
      </nav>
    }
  `
})
export class MyOrdersComponent {
  readonly page = input.required<PagedResponse<OrderDto>>();
  readonly pageSize = input.required<number>();
  readonly loading = input(false);
  readonly opened = output<number>();
  readonly turned = output<number>();

  protected readonly placedAt = placedAt;
  protected readonly productsOf = productsOf;
  protected readonly range = computed(() => {
    const { content, currentPage, totalElements } = this.page();
    const first = currentPage * this.pageSize();
    return `${first + 1}–${first + content.length} of ${totalElements}`;
  });
}
