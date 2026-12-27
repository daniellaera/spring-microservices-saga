import { OrderDto } from '../core/services/order.service';

type Cancelled = Pick<OrderDto, 'status' | 'cancellationReason'>;

const REFUND = 'The order was cancelled and your payment is refunded in full.';

/** Why an order was cancelled, in the customer's words. The reasons are inventory-service's RejectionReason names. */
export function whyCancelled({ cancellationReason }: Pick<OrderDto, 'cancellationReason'>): string {
  switch (cancellationReason) {
    // also a tampered price: the shop can't tell the two apart
    case 'PRICE_MISMATCH':
      return `The price of a product had changed by the time you paid. ${REFUND} The products show the current prices.`;
    case 'INSUFFICIENT_STOCK':
      return `There was not enough of a product left in stock. ${REFUND}`;
    case 'UNKNOWN_PRODUCT':
      return `A product is no longer sold. ${REFUND}`;
    // not known: the payment, or an order from before the reason was recorded
    case undefined:
    case null:
      return 'This order could not be completed: a product was out of stock, or the payment was not accepted.';
    default:
      return `The shop could not accept this order. ${REFUND}`;
  }
}

/** The order with what its end added to it: an order seen before that has no reason yet. */
export function withReason<T extends Cancelled & { id: number }>(order: T, reasons: ReadonlyMap<number, string>): T {
  const cancellationReason = reasons.get(order.id);
  return cancellationReason && order.status === 'CANCELLED' ? { ...order, cancellationReason } : order;
}
