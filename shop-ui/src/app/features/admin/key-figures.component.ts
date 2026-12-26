import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { OrderStats } from '../../core/services/dashboard.service';
import { count, money, moneyRounded, percent } from '../../shared/format';
import { compare } from './compare';

/** Revenue, large; and the three figures that explain it. Each with its change since the previous period. */
@Component({
  selector: 'app-key-figures',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    dl { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 1.25rem 3.5rem; margin: 0; }
    dl > div:first-child { flex: 1 1 22rem; }
    dt { color: var(--shop-muted); }
    dd { margin: 0; }
    .value { font-size: 1.85rem; font-weight: 600; line-height: 1.25; letter-spacing: -0.015em; white-space: nowrap; }
    .revenue { font-size: clamp(2.6rem, 9vw, 4rem); line-height: 1.1; letter-spacing: -0.03em; }
    .change { color: var(--shop-muted); }
    .change b { font-weight: 600; white-space: nowrap; }
    .change .pi { font-size: 0.8em; }
    .good { color: var(--shop-good); }
    .bad { color: var(--shop-bad); }
    .note { margin: 0.75rem 0 0; color: var(--shop-muted); }
    @media (max-width: 1100px) { dl { gap: 1.25rem 2rem; } dl > div:first-child { flex-basis: 16rem; } }
    @media (max-width: 599px) { dl { display: grid; grid-template-columns: 1fr 1fr; gap: 1.25rem; } dl > div:first-child { grid-column: 1 / -1; } }
  `,
  template: `
    <dl>
      @for (figure of figures(); track figure.label; let first = $first) {
        <div [attr.data-testid]="'figure-' + figure.id">
          <dt>{{ figure.label }}</dt>
          <dd class="value" [class.revenue]="first" [title]="figure.exact">{{ figure.value }}</dd>
          <dd class="change">
            @if (figure.change; as change) {
              <b [class]="change.tone"><i [class]="change.icon" aria-hidden="true"></i> {{ change.text }}</b>
              @if (first) { from {{ previous() }} }
            } @else { {{ first ? 'Nothing to compare with in ' + previous() : 'No comparison' }} }
          </dd>
        </div>
      }
    </dl>
    @if (stats().current.confirmedWithoutAmount; as missing) {
      <p class="note">{{ missing }} confirmed {{ missing === 1 ? 'order has' : 'orders have' }} no amount and
        {{ missing === 1 ? 'counts' : 'count' }} as {{ zero }} in the revenue and the average.</p>
    }
  `
})
export class KeyFiguresComponent {
  readonly stats = input.required<OrderStats>();
  /** "yesterday", "the previous 7 days" */
  readonly previous = input.required<string>();
  protected readonly zero = moneyRounded(0);

  protected readonly figures = computed(() => {
    const { current: now, previous: then } = this.stats();
    return [
      {
        id: 'revenue', label: 'Revenue from confirmed orders', value: moneyRounded(now.revenue), exact: money(now.revenue),
        change: compare(now.revenue, then.revenue)
      },
      { id: 'placed', label: 'Orders placed', value: count(now.placed), exact: '', change: compare(now.placed, then.placed) },
      {
        id: 'rate', label: 'Confirmation rate', value: percent(now.confirmationRate),
        exact: `${now.confirmed} confirmed, ${now.cancelled} cancelled`,
        change: compare(now.confirmationRate, then.confirmationRate, 'points')
      },
      {
        id: 'average', label: 'Average order', value: moneyRounded(now.averageOrderValue), exact: money(now.averageOrderValue),
        change: compare(now.averageOrderValue, then.averageOrderValue)
      }
    ];
  });
}
