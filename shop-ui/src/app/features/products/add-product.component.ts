import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { take } from 'rxjs';
import { ProductService } from '../../core/services/product.service';
import { handleHttpError } from '../../core/utils/error-handler.util';

@Component({
  selector: 'app-add-product',
  imports: [FormsModule, ButtonModule, DialogModule, InputNumberModule, InputTextModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    form { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    form > div { display: grid; gap: 0.35rem; min-width: 0; }
    .wide { grid-column: 1 / -1; }
    label { font-weight: 600; }
    .actions { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `,
  template: `
    <p-dialog header="Add product" [visible]="true" (visibleChange)="$event || closed.emit()" [modal]="true" [draggable]="false"
              [style]="{ width: 'min(440px, 95vw)' }">
      <form (ngSubmit)="save()">
        <div class="wide">
          <label for="product-name">Product name</label>
          <input pInputText id="product-name" name="name" maxlength="255" [(ngModel)]="name" />
        </div>
        <div>
          <label for="product-stock">Initial stock</label>
          <p-inputNumber inputId="product-stock" name="quantity" [(ngModel)]="quantity" [min]="1" styleClass="w-full" inputStyleClass="w-full" />
        </div>
        <div>
          <label for="product-price">Price (€)</label>
          <p-inputNumber inputId="product-price" name="price" [(ngModel)]="price" [min]="0" [minFractionDigits]="2" [maxFractionDigits]="2"
                         styleClass="w-full" inputStyleClass="w-full" />
        </div>
        <div class="wide actions">
          <p-button label="Cancel" type="button" [text]="true" severity="secondary" (onClick)="closed.emit()" />
          <p-button label="Add product" type="submit" [loading]="saving()" [disabled]="!name().trim()" />
        </div>
      </form>
    </p-dialog>
  `
})
export class AddProductComponent {
  private products = inject(ProductService);
  private messages = inject(MessageService);

  readonly closed = output<void>();
  readonly added = output<void>();
  protected readonly name = signal('');
  protected readonly quantity = signal(10);
  protected readonly price = signal(0);
  protected readonly saving = signal(false);

  protected save(): void {
    const name = this.name().trim();
    if (!name || this.saving()) return;
    this.saving.set(true);
    this.products.create(name, this.quantity(), this.price()).pipe(take(1)).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: 'Product added', detail: name, life: 3000 });
        this.added.emit();
        this.closed.emit();
      },
      error: err => {
        this.saving.set(false);
        handleHttpError(err, this.messages, 'Could not add the product');
      }
    });
  }
}
