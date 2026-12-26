import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { map } from 'rxjs';
import { LOW_STOCK, ProductDto, ProductService } from '../../core/services/product.service';
import { Block } from '../../shared/block';
import { MoneyPipe } from '../../shared/format.pipes';
import { PanelComponent } from '../../shared/panel.component';
import { RestockComponent } from '../../shared/restock.component';
import { AddProductComponent } from './add-product.component';

/** The catalogue: what is there, how much of it, and adding to both. ?product=<id> points at one. */
@Component({
  selector: 'app-products',
  imports: [ButtonModule, TagModule, MoneyPipe, PanelComponent, RestockComponent, AddProductComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './products.component.scss',
  templateUrl: './products.component.html'
})
export class ProductsComponent {
  private productService = inject(ProductService);

  protected readonly products = new Block<ProductDto[]>();
  protected readonly list = computed(() => [...this.products.data() ?? []].sort((a, b) => a.name.localeCompare(b.name)));
  protected readonly adding = signal(false);
  protected readonly lowStock = LOW_STOCK;
  protected readonly pointedAt = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map(params => Number(params.get('product')) || null)), { initialValue: null });

  constructor() {
    this.load();
    let shown: number | null = null;
    effect(() => {
      const id = this.pointedAt();
      if (!id || id === shown || !this.list().some(product => product.id === id)) return;
      shown = id;
      untracked(() => setTimeout(() => document.getElementById(`product-row-${id}`)?.scrollIntoView({ block: 'center' })));
    });
  }

  protected load(): void {
    this.products.load(this.productService.getAll());
  }
}
