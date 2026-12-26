import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { take } from 'rxjs';
import { CartService } from '../../core/services/cart.service';
import { CheckoutService } from '../../core/services/checkout.service';
import { handleHttpError } from '../../core/utils/error-handler.util';
import { MoneyPipe } from '../../shared/format.pipes';

@Component({
  selector: 'app-cart-drawer',
  imports: [ButtonModule, DrawerModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ul { list-style: none; margin: 0; padding: 0; }
    li { padding: 0.75rem 0; border-bottom: 1px solid var(--shop-line); }
    .name { font-weight: 600; overflow-wrap: anywhere; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
    .quantity { display: flex; align-items: center; }
    .quantity b { min-width: 2rem; text-align: center; }
    .quiet { color: var(--shop-muted); margin: 0; }
    .total { padding: 1rem 0; font-size: 1.15rem; font-weight: 600; }
    .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
    .field-error { margin: 0 0 1rem; }
  `,
  template: `
    <p-drawer [visible]="cart.cartVisible()" (visibleChange)="cart.cartVisible.set($event)"
              header="Your Cart" position="right" [style]="{ width: 'min(400px, 100vw)' }">
      @if (cart.cart(); as content) {
        @if (content.items.length) {
          <p class="quiet">Kept for {{ content.expiresIn }}</p>
          <ul>
            @for (item of content.items; track item.productName) {
              <li>
                <div class="name">{{ item.productName }}</div>
                <div class="row">
                  <span class="num quiet">{{ item.price | money }} each</span>
                  <span class="quantity">
                    <p-button icon="pi pi-minus" [text]="true" [ariaLabel]="'Decrease quantity of ' + item.productName"
                              (onClick)="changeQuantity(item.productName, item.quantity - 1)" />
                    <b class="num">{{ item.quantity }}</b>
                    <p-button icon="pi pi-plus" [text]="true" [ariaLabel]="'Increase quantity of ' + item.productName"
                              (onClick)="changeQuantity(item.productName, item.quantity + 1)" />
                    <p-button icon="pi pi-trash" [text]="true" severity="secondary"
                              [ariaLabel]="'Remove ' + item.productName" (onClick)="remove(item.productName)" />
                  </span>
                </div>
              </li>
            }
          </ul>
          <div class="row total"><span>Total</span><span class="num">{{ content.total | money }}</span></div>
          @if (checkout.startError(); as error) {
            @if (error.fromCart) { <p class="field-error" role="alert">{{ error.message }}</p> }
          }
          <div class="actions">
            <p-button label="Clear cart" severity="secondary" [text]="true" styleClass="w-full" (onClick)="clear()" />
            <p-button label="Checkout" styleClass="w-full" [loading]="checkout.starting()" (onClick)="pay()" />
          </div>
        } @else {
          <p class="quiet">Your cart is empty.</p>
        }
      } @else {
        <p class="quiet">Your cart is empty.</p>
      }
    </p-drawer>
  `
})
export class CartDrawerComponent {
  protected cart = inject(CartService);
  protected checkout = inject(CheckoutService);
  private confirmation = inject(ConfirmationService);
  private messages = inject(MessageService);

  protected changeQuantity(productName: string, quantity: number): void {
    this.cart.updateQuantity(productName, quantity).pipe(take(1)).subscribe({
      error: err => handleHttpError(err, this.messages, 'Could not update cart quantity')
    });
  }

  protected remove(productName: string): void {
    this.cart.removeItem(productName).pipe(take(1)).subscribe({
      error: err => handleHttpError(err, this.messages, 'Could not remove item from cart')
    });
  }

  protected clear(): void {
    this.confirmation.confirm({
      message: 'Remove all items from your cart?',
      header: 'Clear cart',
      acceptLabel: 'Clear',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonStyleClass: 'p-button-text p-button-secondary',
      accept: () => this.cart.clearCart().pipe(take(1)).subscribe({
        next: () => this.cart.cartVisible.set(false),
        error: err => handleHttpError(err, this.messages, 'Could not clear cart')
      })
    });
  }

  protected pay(): void {
    const items = this.cart.cart()?.items ?? [];
    this.checkout.start(items.map(({ productName, quantity, price }) => ({ productName, quantity, price })), true);
  }
}
