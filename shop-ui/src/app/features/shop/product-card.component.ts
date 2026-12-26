import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { LOW_STOCK, ProductDto } from '../../core/services/product.service';
import { MoneyPipe } from '../../shared/format.pipes';

/** One product to buy. There are no pictures in the data, so its name is the picture. */
@Component({
  selector: 'app-product-card',
  imports: [FormsModule, ButtonModule, InputNumberModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-card.component.html',
  styleUrl: './product-card.component.scss'
})
export class ProductCardComponent {
  readonly product = input.required<ProductDto>();
  readonly quantity = model.required<number>();
  /** this product's payment is being set up */
  readonly starting = input(false);
  /** a payment is being set up, for this product or another */
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly add = output<void>();
  readonly buy = output<void>();

  /** "Magic" and "Keyboard": a short name fills two lines */
  protected readonly name = computed(() => {
    const name = this.product().name.trim();
    const split = name.length > 24 ? -1 : name.lastIndexOf(' ');
    return split < 0 ? { first: name, last: '' } : { first: name.slice(0, split), last: name.slice(split + 1) };
  });
  protected readonly soldOut = computed(() => this.product().quantity <= 0);
  protected readonly low = computed(() => this.product().quantity <= LOW_STOCK);
  protected readonly total = computed(() => this.product().price * this.quantity());
  // the field doesn't clamp to the stock: an order over it is blocked, so the amount is always what is shown
  protected readonly exceedsStock = computed(() => !this.soldOut() && this.quantity() > this.product().quantity);
  protected readonly canOrder = computed(() => !this.soldOut() && this.quantity() >= 1 && !this.exceedsStock());
}
