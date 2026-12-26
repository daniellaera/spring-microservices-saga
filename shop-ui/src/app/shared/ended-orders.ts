import { OrderDto } from '../core/services/order.service';

/** A status that has ended never becomes pending again: an answer that left the server before the event did is late. */
export function withStatus(order: OrderDto, ended: ReadonlyMap<number, string>): OrderDto {
  const status = ended.get(order.id);
  return status && status !== order.status ? { ...order, status } : order;
}
