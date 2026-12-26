import { ProductDto } from '../../core/services/product.service';

export interface PaletteItem {
  id: string;
  label: string;
  hint: string;
  path: string;
  query?: Record<string, string | number>;
}

const PAGES: PaletteItem[] = [
  { id: 'page-dashboard', label: 'Dashboard', hint: 'Page', path: '/dashboard' },
  { id: 'page-products', label: 'Products', hint: 'Page', path: '/products' },
  { id: 'page-audit', label: 'Audit trail', hint: 'Page', path: '/audit' }
];
const PRODUCTS = 6;

/** What the palette offers for a text: a number is an order first; then pages, products, and the search for the text. */
export function paletteItems(text: string, products: ProductDto[]): PaletteItem[] {
  const query = text.trim();
  const words = query.toLowerCase();
  const has = (label: string) => label.toLowerCase().includes(words);
  const id = /^#?([1-9]\d{0,8})$/.exec(query)?.[1];
  return [
    ...(id ? [
      { id: 'order', label: `Order ${id}`, hint: 'Details', path: '/dashboard', query: { order: id } },
      { id: 'timeline', label: `Order ${id}`, hint: 'Saga timeline', path: `/audit/orders/${id}` }
    ] : []),
    ...PAGES.filter(page => has(page.label)),
    ...(query ? products.filter(product => has(product.name)).slice(0, PRODUCTS).map(product => ({
      id: `product-${product.id}`, label: product.name, hint: `Product, ${product.quantity} in stock`,
      path: '/products', query: { product: product.id }
    })) : []),
    ...(query ? [{
      id: 'search', label: `Orders with “${query}”`, hint: 'Search all dates', path: '/dashboard', query: { q: query, dates: 'all' }
    }] : [])
  ];
}
