import { OrderDto } from '../../core/services/order.service';
import { withStatus } from '../../shared/ended-orders';
import { follow, productsOf } from './orders-in-view';

const order = (id: number, status = 'PENDING', items: Partial<OrderDto['items'][0]>[] = []): OrderDto =>
  ({ id, status, productName: 'iPad Pro', quantity: 2, items } as OrderDto);

describe('the orders of the shop page', () => {
  it('names the products, also of an order from before order_items', () => {
    expect(productsOf(order(1, 'CONFIRMED', [{ productName: 'MacBook Pro', quantity: 2 }, { productName: 'AirPods', quantity: 1 }])))
      .toBe('2 × MacBook Pro, AirPods');
    expect(productsOf(order(1))).toBe('2 × iPad Pro');
  });

  it('follows pending orders, newest first, each once', () => {
    const followed = follow([], [order(3), order(2, 'CONFIRMED'), order(1)], new Set());
    expect(followed.map(o => o.id)).toEqual([3, 1]);
    expect(follow(followed, [order(4), order(3)], new Set()).map(o => o.id)).toEqual([4, 3, 1]);
  });

  it('does not bring back what was dismissed', () => {
    expect(follow([], [order(3)], new Set([3]))).toEqual([]);
  });

  it('keeps the end of an order when a late answer still says pending', () => {
    const ended = new Map([[3, 'CONFIRMED']]);
    expect(withStatus(order(3), ended).status).toBe('CONFIRMED');
    expect(withStatus(order(4), ended).status).toBe('PENDING');
  });
});
