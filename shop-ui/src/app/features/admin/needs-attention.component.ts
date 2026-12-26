import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { OrderStats, SagaStats } from '../../core/services/dashboard.service';
import { LOW_STOCK, ProductDto } from '../../core/services/product.service';
import { Block } from '../../shared/block';
import { dateTime, money } from '../../shared/format';
import { RestockComponent } from '../../shared/restock.component';

const SHOWN = 4;

const INCIDENTS: Record<string, string> = {
  PAYMENT_REFUND_FAILED: 'Refund failed (give the money back by hand)',
  PAYMENT_DEAD_LETTERED: 'Payment message not processed',
  ORDER_DEAD_LETTERED: 'Order message not processed',
  STOCK_RESERVATION_DEAD_LETTERED: 'Stock reservation not processed',
  STOCK_RESTORE_DEAD_LETTERED: 'Stock not given back',
  OUTBOX_EVENT_FAILED: 'Order event never sent'
};

interface Item {
  id: string;
  text: string;
  detail: string;
  title?: string;
  link?: { path: (string | number)[]; label: string; aria?: string };
  restock?: ProductDto;
}

/** What somebody has to act on. One quiet line when there is nothing, but only once every source has answered. */
@Component({
  selector: 'app-needs-attention',
  imports: [RouterLink, ButtonModule, RestockComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; min-height: 1.5rem; }
    .quiet, .failed { margin: 0; color: var(--shop-muted); }
    .failed { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.5rem; }
    .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 1.25rem 2.5rem; padding: 1rem 1.25rem 1.1rem; border-radius: var(--shop-radius); background: var(--shop-warn-soft); }
    h2 { margin: 0 0 0.35rem; font-size: 1rem; }
    h2 .pi { margin-right: 0.25rem; color: var(--shop-warn); }
    h2 .pi.bad { color: var(--shop-bad); }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; justify-content: space-between; gap: 1rem; padding: 0.2rem 0; }
    li > span { min-width: 0; overflow-wrap: anywhere; }
    .who { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: bottom; }
    a { white-space: nowrap; }
    .more { color: var(--shop-text); }
  `,
  template: `
    @if (groups().length) {
      <div class="groups" data-testid="needs-attention">
        @for (group of groups(); track group.title) {
          <section>
            <h2><i [class]="group.icon" aria-hidden="true"></i> {{ group.title }}</h2>
            <ul>
              @for (item of group.items; track item.id) {
                <li>
                  <span [title]="item.title ?? ''"><span class="who">{{ item.text }},</span>&ngsp;<span class="num">{{ item.detail }}</span></span>
                  @if (item.link; as link) { <a [routerLink]="link.path" [attr.aria-label]="link.aria ?? null">{{ link.label }}</a> }
                  @if (item.restock; as product) { <app-restock [product]="product" (restocked)="products().reload()" /> }
                </li>
              }
              @if (group.more) { <li class="more">and {{ group.more }} more</li> }
            </ul>
          </section>
        }
      </div>
    } @else if (allClear()) {
      <p class="quiet" data-testid="all-clear">
        <i class="pi pi-check" aria-hidden="true"></i> Nothing needs you: no failed events, no stuck orders, enough stock.
      </p>
    }
    @if (unknown().length) {
      <p class="failed" role="alert">
        Could not check {{ unknownNames() }}.
        <p-button label="Check again" size="small" [text]="true" (onClick)="retry.emit()" />
      </p>
    }
  `
})
export class NeedsAttentionComponent {
  readonly saga = input.required<Block<SagaStats>>();
  readonly orders = input.required<Block<OrderStats>>();
  readonly products = input.required<Block<ProductDto[]>>();
  readonly retry = output<void>();

  private sources = computed(() => [
    { block: this.saga(), what: 'failed events' }, { block: this.orders(), what: 'stuck orders' }, { block: this.products(), what: 'the stock' }
  ]);
  protected readonly unknown = computed(() => this.sources().filter(s => s.block.failed()).map(s => s.what));
  protected readonly unknownNames = computed(() => new Intl.ListFormat('en-GB').format(this.unknown()));
  protected readonly allClear = computed(() => this.sources().every(s => s.block.data() && !s.block.failed()));

  protected readonly groups = computed(() => {
    const incidents = this.saga().data()?.incidents;
    const stuck = this.orders().data()?.stuckOrders;
    const low = (this.products().data() ?? []).filter(p => p.quantity <= LOW_STOCK).sort((a, b) => a.quantity - b.quantity);
    const group = (title: string, icon: string, total: number, items: Item[]) =>
      ({ title: `${title} (${total})`, icon, items: items.slice(0, SHOWN), more: total - Math.min(SHOWN, items.length) });
    return [
      ...(incidents?.count ? [group('Failed events', 'pi pi-exclamation-circle bad', incidents.count, incidents.latest.map(i => ({
        id: `event-${i.eventId}`, text: INCIDENTS[i.eventType] ?? i.eventType, detail: dateTime(i.recordedAt),
        link: i.orderId === null ? { path: ['/audit'], label: 'Audit trail' } : timeline(i.orderId)
      })))] : []),
      ...(stuck?.count ? [group('Pending for over 5 minutes', 'pi pi-clock', stuck.count, stuck.oldest.map(o => ({
        id: `order-${o.id}`, text: o.userEmail ?? 'Unknown customer', title: o.userEmail ?? '', detail: `${money(o.totalAmount)}, since ${dateTime(o.placedAt)}`,
        link: timeline(o.id)
      })))] : []),
      ...(low.length ? [group('Low stock', 'pi pi-box', low.length, low.map(p => ({
        id: `product-${p.id}`, text: p.name, detail: p.quantity === 0 ? 'out of stock' : `${p.quantity} left`,
        restock: p
      })))] : [])
    ];
  });
}

const timeline = (orderId: number) =>
  ({ path: ['/audit/orders', orderId], label: `Order ${orderId}`, aria: `Timeline of order ${orderId}` });
