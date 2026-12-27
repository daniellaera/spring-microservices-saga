import { whyCancelled, withReason } from './cancellation';

describe('why an order was cancelled', () => {
  it('says that a price has changed, that the money comes back, and where the new price is', () => {
    const text = whyCancelled({ cancellationReason: 'PRICE_MISMATCH' });
    expect(text).toContain('price of a product had changed');
    expect(text).toContain('refunded in full');
    expect(text).toContain('current prices');
  });

  it('tells an empty stock from a price', () => {
    expect(whyCancelled({ cancellationReason: 'INSUFFICIENT_STOCK' })).toContain('not enough of a product left');
  });

  it('promises no refund when the reason is not known: a declined card took no money', () => {
    expect(whyCancelled({})).toBe('This order could not be completed: a product was out of stock, or the payment was not accepted.');
  });

  it('shows no code for a reason it has no words for', () => {
    expect(whyCancelled({ cancellationReason: 'SOMETHING_NEW' }))
      .toBe('The shop could not accept this order. The order was cancelled and your payment is refunded in full.');
  });

  it('adds the reason to a cancelled order only', () => {
    const reasons = new Map([[3, 'PRICE_MISMATCH'], [4, 'PRICE_MISMATCH']]);
    expect(withReason({ id: 3, status: 'CANCELLED' }, reasons)).toEqual({ id: 3, status: 'CANCELLED', cancellationReason: 'PRICE_MISMATCH' });
    expect(withReason({ id: 4, status: 'CONFIRMED' }, reasons)).toEqual({ id: 4, status: 'CONFIRMED' });
    expect(withReason({ id: 5, status: 'CANCELLED' }, reasons)).toEqual({ id: 5, status: 'CANCELLED' });
  });
});
