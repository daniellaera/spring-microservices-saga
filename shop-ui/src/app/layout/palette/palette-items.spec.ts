import { paletteItems } from './palette-items';

const PRODUCTS = [{ id: 3, name: 'iPad Pro', quantity: 7, price: 799.99 }, { id: 2, name: 'MacBook Pro', quantity: 0, price: 1299.99 }];
const labels = (text: string) => paletteItems(text, PRODUCTS).map(item => `${item.label} (${item.hint})`);

describe('paletteItems', () => {
  it('starts with the pages', () => {
    expect(labels('')).toEqual(['Dashboard (Page)', 'Products (Page)', 'Audit trail (Page)']);
  });

  it('takes a number for an order, and still searches for it', () => {
    for (const text of ['10864', ' #10864 ']) {
      expect(paletteItems(text, PRODUCTS).slice(0, 2)).toMatchObject([
        { path: '/dashboard', query: { order: '10864' } }, { path: '/audit/orders/10864' }
      ]);
    }
    expect(paletteItems('10864', PRODUCTS).at(-1)).toMatchObject({ query: { q: '10864', dates: 'all' } });
    // ids start at 1 and the dashboard reads nine digits
    expect(labels('0')).toEqual(['Orders with “0” (Search all dates)']);
    expect(labels('1234567890')).toHaveLength(1);
  });

  it('finds pages and products by a part of their name', () => {
    expect(labels('pro')).toEqual([
      'Products (Page)', 'iPad Pro (Product, 7 in stock)', 'MacBook Pro (Product, 0 in stock)', 'Orders with “pro” (Search all dates)'
    ]);
  });
});
