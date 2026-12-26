import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { CheckoutService } from '../../core/services/checkout.service';
import { MoneyPipe } from '../../shared/format.pipes';

/** The payment dialog. Everything it does is in CheckoutService. */
@Component({
  selector: 'app-checkout-dialog',
  imports: [ButtonModule, DialogModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .line { display: flex; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; }
    .line span:first-child { overflow-wrap: anywhere; }
    .name { font-weight: 600; font-size: 1.15rem; overflow-wrap: anywhere; }
    .total { margin-top: 0.5rem; padding-top: 0.5rem; border-top: 1px solid var(--shop-line); font-weight: 600; font-size: 1.15rem; }
    .card { min-height: 200px; margin: 1rem 0; }
    .error {
      display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 1rem;
      padding: 0.5rem 0.75rem; border-radius: var(--shop-radius); color: var(--shop-bad); background: var(--shop-bad-soft);
    }
    .note { margin: 0; color: var(--shop-muted); font-size: 0.9rem; }
  `,
  template: `
    <p-dialog header="Complete your payment" [visible]="!!checkout.purchase()" [modal]="true" [closable]="false"
              [draggable]="false" [style]="{ width: 'min(480px, 95vw)' }" (onShow)="checkout.mountCard()">
      @if (checkout.purchase(); as purchase) {
        <div class="inset">
          @if (purchase.fromCart) {
            @for (item of purchase.items; track item.productName) {
              <div class="line">
                <span>{{ item.quantity }} × {{ item.productName }}</span>
                <span class="num">{{ item.quantity * item.price | money }}</span>
              </div>
            }
            <div class="total">Total: <span class="num">{{ purchase.total | money }}</span></div>
          } @else {
            @for (item of purchase.items; track item.productName) {
              <div class="name">{{ item.productName }}</div>
              <div class="num">{{ item.quantity }} × {{ item.price | money }} = {{ purchase.total | money }}</div>
            }
          }
        </div>
      }

      <div id="stripe-payment-element" class="card"></div>

      @if (checkout.paymentError(); as error) {
        <div class="error" role="alert" data-testid="payment-error">
          <span>{{ error }}</span>
          @if (!checkout.cardReady()) {
            <p-button label="Retry" icon="pi pi-refresh" [text]="true" size="small" (onClick)="checkout.mountCard()" />
          }
        </div>
      }
      <p class="note"><i class="pi pi-lock"></i> Secured by Stripe. Test card: 4242 4242 4242 4242</p>

      <ng-template #footer>
        <p-button label="Cancel" [text]="true" severity="secondary" (onClick)="checkout.close()" />
        <p-button label="Pay now" icon="pi pi-credit-card" [loading]="checkout.paying()"
                  [disabled]="!checkout.cardReady()" (onClick)="checkout.pay()" />
      </ng-template>
    </p-dialog>
  `
})
export class CheckoutDialogComponent {
  protected checkout = inject(CheckoutService);
}
