import { Component, computed, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { take } from 'rxjs';
import { AuthService } from './core/services/auth.service';
import { CartService } from './core/services/cart.service';
import { CheckoutService } from './core/services/checkout.service';
import { CUSTOMER_STREAM, OrderStreamService } from './core/services/order-stream.service';
import { OrderTracker } from './core/services/order-tracker.service';
import { PaymentService } from './core/services/payment.service';
import { handleHttpError } from './core/utils/error-handler.util';
import { CartDrawerComponent } from './layout/cart/cart-drawer.component';
import { CheckoutDialogComponent } from './layout/checkout/checkout-dialog.component';
import { NavbarComponent } from './layout/navbar/navbar.component';

/** The shell: what is there on every page, with the messages, the cart and the checkout the pages share. */
@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet, NavbarComponent, ConfirmDialogModule, ToastModule, CartDrawerComponent, CheckoutDialogComponent
  ],
  providers: [MessageService, CheckoutService, OrderTracker],
  template: `
    <p-confirmDialog [pt]="confirmAttributes" />
    <app-navbar />
    <main>
      <router-outlet />
    </main>
    <p-toast [breakpoints]="{ '480px': { width: 'auto', left: '1rem', right: '1rem' } }" />
    @defer (when cart.cartVisible(); prefetch on idle) {
      <app-cart-drawer />
    }
    @defer (when checkout.purchase(); prefetch on idle) {
      <app-checkout-dialog />
    }
  `
})
export class App {
  private auth = inject(AuthService);
  private stream = inject(OrderStreamService);
  private messages = inject(MessageService);
  private payments = inject(PaymentService);
  protected cart = inject(CartService);
  protected checkout = inject(CheckoutService);

  // PrimeNG puts role=alertdialog on the element around the dialog too, where it has no name and never goes away
  protected confirmAttributes = { host: { role: 'presentation' } };

  protected isCustomer = computed(() => this.auth.isLoggedIn() && !this.auth.isAdmin());

  constructor() {
    const tracker = inject(OrderTracker);
    this.checkout.placed.subscribe(order => tracker.track(order));

    // the admins' stream belongs to their dashboard, which starts and stops it
    effect(() => {
      if (this.isCustomer()) {
        untracked(() => this.openShop());
      } else if (!this.auth.isLoggedIn()) {
        untracked(() => this.stream.stop());
      }
    });
  }

  private openShop(): void {
    this.stream.start(CUSTOMER_STREAM);
    this.payments.prepare();
    this.cart.getCart().pipe(take(1)).subscribe({
      error: err => handleHttpError(err, this.messages, 'Could not load cart')
    });
  }
}
