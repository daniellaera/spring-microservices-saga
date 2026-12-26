import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, model, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { ProductDto, ProductService } from '../../core/services/product.service';
import { Block } from '../../shared/block';
import { PaletteItem, paletteItems } from './palette-items';

/** Cmd+K or Ctrl+K: to an order, a product or a page with a few keys. */
@Component({
  selector: 'app-command-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    dialog { width: min(560px, 94vw); margin: 10vh auto auto; padding: 0; border: 1px solid var(--shop-line); border-radius: var(--shop-radius); background: var(--shop-panel); color: var(--shop-text); }
    dialog::backdrop { background: var(--p-mask-background); }
    input { width: 100%; height: 52px; padding: 0 1.25rem; border: 0; border-bottom: 1px solid var(--shop-line); outline: 0; background: none; color: inherit; font-size: 1.15rem; }
    ul { max-height: min(24rem, 60vh); margin: 0; padding: 0.5rem; overflow-y: auto; list-style: none; }
    li { display: flex; justify-content: space-between; gap: 1rem; padding: 0.6rem 0.75rem; border-radius: var(--shop-radius); cursor: pointer; }
    li > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    li > :last-child { color: var(--shop-muted); white-space: nowrap; }
    li[aria-selected=true] { background: var(--shop-accent-soft); }
  `,
  template: `
    <!-- the browser's own dialog: it takes the focus at once, keeps it, and gives it back -->
    <dialog #dialog aria-label="Go to" (close)="visible.set(false)" (click)="$event.target === dialog && dialog.close()">
      <input #box type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
             aria-label="Go to an order, a product or a page" placeholder="Order id, product, page or text" autocomplete="off" spellcheck="false"
             maxlength="100" [attr.aria-activedescendant]="active() ? 'palette-' + active()!.id : null"
             (input)="search(box.value)" (keydown)="onKey($event)" />
      <ul id="palette-list" role="listbox" aria-label="Results">
        @for (item of items(); track item.id; let index = $index) {
          <li role="option" [id]="'palette-' + item.id" [attr.aria-selected]="item === active()" (click)="go(item)"
              (mousemove)="index === chosen() || chosen.set(index)">
            <span>{{ item.label }}</span><span>{{ item.hint }}</span>
          </li>
        }
      </ul>
    </dialog>
  `
})
export class CommandPaletteComponent {
  private router = inject(Router);

  readonly visible = model.required<boolean>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly text = signal('');
  // without them it still goes to pages and orders
  private readonly products = new Block<ProductDto[]>();
  protected readonly items = computed(() => paletteItems(this.text(), this.products.data() ?? []));
  protected readonly chosen = signal(0);
  protected readonly active = computed(() => this.items()[Math.min(this.chosen(), this.items().length - 1)]);

  constructor() {
    this.products.load(inject(ProductService).getAll());
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  protected search(text: string): void {
    this.text.set(text);
    this.chosen.set(0);
  }

  protected onKey(event: KeyboardEvent): void {
    const count = this.items().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.chosen.set((this.chosen() + (event.key === 'ArrowDown' ? 1 : count - 1)) % Math.max(count, 1));
      const id = `palette-${this.active()?.id}`;
      setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest' }));
    } else if (event.key === 'Enter' && this.active()) {
      event.preventDefault();
      this.go(this.active()!);
    }
  }

  protected go(item: PaletteItem): void {
    this.dialog().nativeElement.close();
    // an order opens over the dashboard as it is
    const keep = item.id === 'order' && this.router.url.split('?')[0] === '/dashboard';
    this.router.navigate([item.path], { queryParams: item.query, queryParamsHandling: keep ? 'merge' : '' });
  }
}
