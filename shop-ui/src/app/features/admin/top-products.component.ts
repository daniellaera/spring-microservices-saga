import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TopProduct } from '../../core/services/dashboard.service';
import { ProductDto } from '../../core/services/product.service';
import { count, moneyRounded } from '../../shared/format';
import { LOW_STOCK } from './needs-attention.component';

@Component({
  selector: 'app-top-products',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    table { width: 100%; border-collapse: collapse; }
    th { padding: 0 0 0.35rem; color: var(--shop-muted); font-weight: 400; text-align: left; }
    td { padding: 0.45rem 0; border-top: 1px solid var(--shop-line); }
    td:first-child { width: 32%; padding-right: 1rem; font-weight: 500; overflow-wrap: anywhere; }
    .right { padding-left: 2rem; text-align: right; white-space: nowrap; }
    @media (max-width: 480px) { .right { padding-left: 0.75rem; } }
    .bar { width: 100%; padding-right: 0; }
    .bar i { display: block; height: 10px; border-radius: 0 3px 3px 0; background: var(--shop-accent); }
    .low { color: var(--shop-warn); font-weight: 600; }
    .none { margin: 0; color: var(--shop-muted); }
    @media (max-width: 767px) { .bar { display: none; } td:first-child { width: auto; } }
  `,
  template: `
    @if (rows().length) {
      <table>
        <thead>
          <tr>
            <th scope="col">Product</th><th scope="col" class="bar"><span class="visually-hidden">Share</span></th>
            <th scope="col" class="right">Revenue</th><th scope="col" class="right">Sold</th><th scope="col" class="right">In stock</th>
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track row.name) {
            <tr>
              <td>{{ row.name }}</td>
              <td class="bar" aria-hidden="true"><i [style.width.%]="row.share"></i></td>
              <td class="right num">{{ row.revenue }}</td>
              <td class="right num">{{ row.units }}</td>
              <td class="right num" [class.low]="row.low">{{ row.stock }}@if (row.low) {<span class="visually-hidden"> (low)</span>}</td>
            </tr>
          }
        </tbody>
      </table>
    } @else { <p class="none">No confirmed order in this period.</p> }
  `
})
export class TopProductsComponent {
  readonly top = input.required<TopProduct[]>();
  /** null while the stock is unknown */
  readonly products = input.required<ProductDto[] | null>();

  protected readonly rows = computed(() => {
    const most = Math.max(...this.top().map(p => p.revenue), 0);
    return this.top().map(product => {
      const stock = this.products()?.find(p => p.name === product.productName)?.quantity;
      return {
        name: product.productName,
        share: most > 0 ? product.revenue / most * 100 : 0,
        revenue: moneyRounded(product.revenue),
        units: count(product.units),
        stock: count(stock),
        low: stock !== undefined && stock <= LOW_STOCK
      };
    });
  });
}
