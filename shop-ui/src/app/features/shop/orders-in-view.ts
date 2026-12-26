import { OrderDto } from '../../core/services/order.service';

/** The products of an order in one line: "2 × MacBook Pro, AirPods Pro". */
export function productsOf(order: OrderDto): string {
  // an order from before order_items has its one product on itself
  const items = order.items?.length ? order.items : [order];
  return items.map(item => item.quantity > 1 ? `${item.quantity} × ${item.productName}` : item.productName).join(', ');
}

/**
 * The orders to follow at the top of the page: those that were pending when seen, newest first. One that has ended
 * stays until it is dismissed, so that its result can be read.
 */
export function follow(followed: OrderDto[], seen: OrderDto[], dismissed: ReadonlySet<number>): OrderDto[] {
  const known = new Set(followed.map(order => order.id));
  const added = seen.filter(order => order.status === 'PENDING' && !known.has(order.id) && !dismissed.has(order.id));
  return added.length ? [...added, ...followed].sort((a, b) => b.id - a.id) : followed;
}

/** A status that has ended never becomes pending again: an answer that left the server before the event did is late. */
export function withStatus(order: OrderDto, ended: ReadonlyMap<number, string>): OrderDto {
  const status = ended.get(order.id);
  return status && status !== order.status ? { ...order, status } : order;
}
