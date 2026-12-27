import { Injectable, NgZone, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import type { StripeElements, StripePaymentElement } from '@stripe/stripe-js';
import { MessageService } from 'primeng/api';
import { Subject, Subscription, take } from 'rxjs';
import { CartService } from './cart.service';
import { OrderDto, OrderItemInput, OrderService } from './order.service';
import { PaymentIntentResponse, PaymentService } from './payment.service';

/** What the open dialog pays for: the order is created from these items, so it matches the intent's amount. */
export interface Purchase {
  intent: PaymentIntentResponse;
  items: OrderItemInput[];
  total: number;
  fromCart: boolean;
}

/**
 * The one checkout of the app, for the cart and for "Buy now": a PaymentIntent, the card form of the payment dialog,
 * then the order. Provided by the app shell, so it is there on every page.
 */
@Injectable()
export class CheckoutService {
  private payments = inject(PaymentService);
  private orders = inject(OrderService);
  private cart = inject(CartService);
  private messages = inject(MessageService);
  private zone = inject(NgZone);

  /** the dialog is open while there is one */
  readonly purchase = signal<Purchase | null>(null);
  /** waiting for the PaymentIntent */
  readonly starting = signal(false);
  readonly startError = signal<{ message: string; items: OrderItemInput[]; fromCart: boolean } | null>(null);
  readonly paying = signal(false);
  readonly paymentError = signal<string | null>(null);
  readonly cardReady = signal(false);

  readonly placed = new Subject<OrderDto>();

  private setup: Subscription | null = null;
  private elements: StripeElements | null = null;
  private card: StripePaymentElement | null = null;
  // One PaymentIntent per purchase: a retry of the same purchase (after Cancel or an error) reuses its
  // intent; a different purchase gets a new one, and a paid intent is never reused
  private openIntent: { purchaseKey: string; intent: PaymentIntentResponse } | null = null;

  /** Step 1: "Buy now" or "Checkout" gets the purchase's PaymentIntent and opens the dialog. */
  start(items: OrderItemInput[], fromCart: boolean): void {
    if (this.starting() || items.length === 0) return;
    this.startError.set(null);
    const purchaseKey = JSON.stringify(items);
    if (this.openIntent?.purchaseKey === purchaseKey) {
      this.open(this.openIntent.intent, items, fromCart);
      return;
    }

    this.starting.set(true);
    const amountInCents = Math.round(totalOf(items) * 100);
    this.setup = this.payments.createPaymentIntent(amountInCents, 'eur', items.map(i => i.productName).join(', '))
      .pipe(take(1)).subscribe({
        next: intent => {
          this.starting.set(false);
          this.openIntent = { purchaseKey, intent };
          this.open(intent, items, fromCart);
        },
        error: (err: HttpErrorResponse) => {
          this.starting.set(false);
          const message = setupError(err);
          this.startError.set({ message, items, fromCart });
          this.messages.add({ severity: 'error', summary: 'Payment setup failed', detail: message, life: 6000 });
        }
      });
  }

  // The card form mounts once the dialog is shown (mountCard), not after a guessed delay
  private open(intent: PaymentIntentResponse, items: OrderItemInput[], fromCart: boolean): void {
    this.close();
    if (fromCart) {
      this.cart.cartVisible.set(false);
    }
    this.purchase.set({ intent, items, total: totalOf(items), fromCart });
  }

  /** Called when the dialog is shown (#stripe-payment-element is in the DOM), and to try again after an error. */
  async mountCard(): Promise<void> {
    const purchase = this.purchase();
    if (!purchase) return;
    this.destroyCard();
    this.paymentError.set(null);
    try {
      const stripe = await this.payments.getStripe(purchase.intent.publishableKey);
      if (!stripe) {
        throw new Error('Stripe.js is not available');
      }
      // the dialog may have been closed, or opened again, while Stripe.js was loading
      if (this.purchase() !== purchase) return;

      this.elements = stripe.elements({ clientSecret: purchase.intent.clientSecret });
      const card = this.elements.create('payment');
      card.on('ready', () => this.zone.run(() => this.cardReady.set(true)));
      card.on('loaderror', event => this.zone.run(() => this.showCardError(event.error?.message)));
      card.mount('#stripe-payment-element');
      this.card = card;
    } catch (err) {
      if (this.purchase() === purchase) {
        this.showCardError((err as Error)?.message);
      }
    }
  }

  private showCardError(detail?: string): void {
    this.destroyCard();
    const message = `The payment form could not be loaded${detail ? ': ' + detail : '.'}`;
    this.paymentError.set(message);
    this.messages.add({ severity: 'error', summary: 'Payment form unavailable', detail: message, life: 6000 });
  }

  /** Step 2: the card is entered: confirm with Stripe, then create the order. */
  async pay(): Promise<void> {
    const purchase = this.purchase();
    if (this.paying()) return;
    if (!purchase || !this.elements || !this.cardReady()) {
      this.showPaymentError('The payment form is not ready yet. Wait for it to load, or retry.');
      return;
    }
    this.paying.set(true);
    this.paymentError.set(null);

    try {
      const stripe = await this.payments.getStripe(purchase.intent.publishableKey);
      if (!stripe) {
        throw new Error('Stripe.js is not available');
      }
      // cancelled, or signed out, in the meantime: nothing may be charged any more
      if (this.purchase() !== purchase) return;
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements: this.elements,
        confirmParams: { return_url: window.location.href },
        redirect: 'if_required'
      });

      if (error) {
        this.showPaymentError(error.message || 'Card was declined');
        return;
      }
      if (paymentIntent?.status !== 'succeeded') {
        this.showPaymentError(`The payment was not completed (status: ${paymentIntent?.status ?? 'unknown'}).`);
        return;
      }
      // paid: this intent must never pay for another purchase
      this.openIntent = null;
      this.placeOrder(purchase, paymentIntent.id);
    } catch (err) {
      this.showPaymentError((err as Error)?.message || 'Something went wrong. Please try again.');
    }
  }

  private showPaymentError(detail: string): void {
    this.paying.set(false);
    this.paymentError.set(detail);
    this.messages.add({ severity: 'error', summary: 'Payment failed', detail, life: 5000 });
  }

  /** Step 3: paid: create the order of the dialog's items with the payment's id. */
  private placeOrder({ items, fromCart }: Purchase, paymentIntentId: string): void {
    this.orders.createOrder(items, paymentIntentId).pipe(take(1)).subscribe({
      next: order => {
        this.close();
        this.placed.next(order);
        // "Buy now" bought one product: what is in the cart is still to be bought
        if (fromCart) {
          this.cart.clearCart().pipe(take(1)).subscribe({
            error: () => this.messages.add({
              severity: 'error', summary: 'Cart not cleared', detail: 'Order placed, but cart could not be cleared', life: 3000
            })
          });
        }
        this.cart.cartVisible.set(false);
        this.messages.add({
          severity: 'info',
          summary: 'Order submitted',
          detail: fromCart && items.length > 1 ? `Payment received for ${items.length} products.` : 'Payment received.',
          life: 3000
        });
      },
      error: err => {
        // the payment went through: close the dialog, so that it can't be paid twice
        this.close();
        this.messages.add({
          severity: 'error',
          summary: 'Order creation failed',
          detail: `${err?.error?.message || 'Payment succeeded but order failed'} (payment ${paymentIntentId})`,
          sticky: true
        });
      }
    });
  }

  /** Cancel keeps the purchase's intent: starting the same purchase again reopens it. */
  close(): void {
    this.purchase.set(null);
    this.paying.set(false);
    this.paymentError.set(null);
    this.destroyCard();
  }

  /** The session has ended: a payment now would have no order, and its intent belongs to the customer who left. */
  reset(): void {
    this.setup?.unsubscribe();
    this.starting.set(false);
    this.startError.set(null);
    this.openIntent = null;
    this.close();
  }

  private destroyCard(): void {
    this.card?.destroy();
    this.card = null;
    this.elements = null;
    this.cardReady.set(false);
  }
}

function totalOf(items: OrderItemInput[]): number {
  return items.reduce((sum, i) => sum + i.price * i.quantity, 0);
}

function setupError(err: HttpErrorResponse): string {
  if (err.status === 0) {
    return 'The shop could not be reached. Check your connection and try again.';
  }
  // 404: what the gateway answered on a timeout before /fallback/payments existed
  if (err.status === 404 || err.status >= 500) {
    return 'The payment service did not answer. Please try again.';
  }
  return err.error?.message || err.error?.error || 'Please try again.';
}
