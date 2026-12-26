import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, Injector, input, output, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { take } from 'rxjs';
import { ProductDto, ProductService } from '../core/services/product.service';
import { handleHttpError } from '../core/utils/error-handler.util';

/** "Restock", and in its place how many units to add. */
@Component({
  selector: 'app-restock',
  imports: [ButtonModule, InputTextModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: inline-block; }
    form { display: flex; align-items: center; gap: 0.35rem; }
    input { width: 4.5rem; padding-block: 0.3rem; text-align: right; }
    .open { padding: 0; border: 0; background: none; color: var(--shop-accent); text-decoration: underline; cursor: pointer; }
    @media (pointer: coarse) { .open { min-height: 44px; } }
  `,
  template: `
    @if (open()) {
      <form (submit)="$event.preventDefault(); add(units.value)" (keydown.escape)="close()">
        <input #units pInputText type="number" min="1" max="999" step="1" value="10" required
               [attr.aria-label]="'Units to add to ' + product().name" />
        <p-button type="submit" label="Add" size="small" [loading]="saving()" />
        <p-button type="button" label="Cancel" size="small" [text]="true" severity="secondary" (onClick)="close()" />
      </form>
    } @else {
      <button type="button" class="open" [attr.aria-label]="'Restock ' + product().name" (click)="start()">Restock</button>
    }
  `
})
export class RestockComponent {
  private products = inject(ProductService);
  private messages = inject(MessageService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private injector = inject(Injector);

  readonly product = input.required<ProductDto>();
  readonly restocked = output<void>();
  protected readonly open = signal(false);
  protected readonly saving = signal(false);

  protected start(): void {
    this.open.set(true);
    this.focus('input');
  }

  protected close(): void {
    this.open.set(false);
    this.focus('.open');
  }

  protected add(value: string): void {
    const units = Number(value);
    if (this.saving() || !Number.isInteger(units) || units < 1) return;
    this.saving.set(true);
    const { id, name } = this.product();
    this.products.restock(id, units).pipe(take(1)).subscribe({
      next: () => {
        this.saving.set(false);
        this.close();
        this.messages.add({ severity: 'success', summary: 'Restocked', detail: `${units} added to ${name}`, life: 3000 });
        this.restocked.emit();
      },
      error: err => {
        this.saving.set(false);
        handleHttpError(err, this.messages, `Could not restock ${name}`);
      }
    });
  }

  private focus(selector: string): void {
    afterNextRender(() => {
      const element = this.host.querySelector<HTMLElement>(selector);
      element?.focus();
      if (element instanceof HTMLInputElement) element.select();
    }, { injector: this.injector });
  }
}
