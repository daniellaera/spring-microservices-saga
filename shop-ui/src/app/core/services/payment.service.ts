import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import type { Stripe } from '@stripe/stripe-js';

// importing it adds Stripe's script to the page: only where somebody may pay, so never in a static import
const stripeJs = () => import('@stripe/stripe-js');

export interface PaymentIntentResponse {
  clientSecret: string;
  paymentIntentId: string;
  status: string;
  publishableKey: string;
}

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private stripe: Stripe | null = null;

  constructor(private http: HttpClient) {}

  createPaymentIntent(amount: number, currency: string = 'eur', productName: string = ''): Observable<PaymentIntentResponse> {
    return this.http.post<PaymentIntentResponse>('/payments/create-intent', { amount, currency, productName });
  }

  /** Fetches Stripe.js ahead of the first payment. A failure shows when it is needed. */
  prepare(): void {
    stripeJs().catch(() => {});
  }

  async getStripe(publishableKey: string): Promise<Stripe | null> {
    if (!this.stripe) {
      const { loadStripe } = await stripeJs();
      this.stripe = await loadStripe(publishableKey);
    }
    return this.stripe;
  }

  confirmPayment(paymentIntentId: string): Observable<{ success: boolean }> {
    return this.http.get<{ success: boolean }>(`/payments/confirm/${paymentIntentId}`);
  }
}
