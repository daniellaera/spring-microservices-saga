import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from 'primeng/api';
import { take } from 'rxjs';
import { CartService } from '../../core/services/cart.service';
import { CheckoutService } from '../../core/services/checkout.service';
import { OrderStreamService } from '../../core/services/order-stream.service';
import { OrderTracker } from '../../core/services/order-tracker.service';
import { OrderDto, OrderService, PagedResponse } from '../../core/services/order.service';
import { ProductDto, ProductService } from '../../core/services/product.service';
import { handleHttpError } from '../../core/utils/error-handler.util';
import { Block } from '../../shared/block';
import { withReason } from '../../shared/cancellation';
import { withStatus } from '../../shared/ended-orders';
import { OrderDetailsComponent } from '../../shared/order-details.component';
import { PanelComponent } from '../../shared/panel.component';
import { CurrentOrderComponent } from './current-order.component';
import { MyOrdersComponent } from './my-orders.component';
import { follow } from './orders-in-view';
import { ProductCardComponent } from './product-card.component';

const PAGE_SIZE = 10;

/** The customers' page: the order on its way, the products, and the orders of before once there are any. */
@Component({
  selector: 'app-shop',
  imports: [PanelComponent, ProductCardComponent, CurrentOrderComponent, MyOrdersComponent, OrderDetailsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shop.component.html',
  styleUrl: './shop.component.scss'
})
export class ShopComponent {
  private orderService = inject(OrderService);
  private productService = inject(ProductService);
  private cart = inject(CartService);
  private messages = inject(MessageService);
  protected checkout = inject(CheckoutService);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly products = new Block<ProductDto[]>();
  protected readonly orders = new Block<PagedResponse<OrderDto>>();
  private page = 0;
  private stream = inject(OrderStreamService);
  private askedWhileLive = false;

  // what can be bought comes first
  protected readonly catalog = computed(() =>
    [...this.products.data() ?? []].sort((a, b) => Number(a.quantity <= 0) - Number(b.quantity <= 0) || a.id - b.id));
  /** by product id; 1 when it was not changed */
  protected readonly quantities = signal<Partial<Record<number, number>>>({});
  private readonly buying = signal<string | null>(null);

  private readonly followed = signal<OrderDto[]>([]);
  private readonly dismissed = new Set<number>();
  private readonly ended = signal<ReadonlyMap<number, string>>(new Map());
  // the stream only tells the status; the reason of a cancellation comes with the order itself
  private readonly reasons = signal<ReadonlyMap<number, string>>(new Map());
  protected readonly current = computed(() =>
    this.followed().map(order => withReason(withStatus(order, this.ended()), this.reasons())));
  protected readonly myOrders = computed(() => {
    const list = this.orders.data();
    return list && { ...list, content: list.content.map(order => withStatus(order, this.ended())) };
  });

  protected readonly openOrder = signal<number | null>(null);
  /** loads the open order again when one has ended */
  protected readonly version = computed(() => this.ended().size);

  constructor() {
    this.loadProducts();
    this.loadOrders();

    // also what was already pending before this visit
    effect(() => {
      const seen = this.myOrders()?.content ?? [];
      untracked(() => this.followed.update(list => follow(list, seen, this.dismissed)));
    });
    this.checkout.placed.pipe(takeUntilDestroyed()).subscribe(order => {
      this.quantities.set({});
      this.followed.update(list => follow(list, [order], this.dismissed));
      this.loadProducts();
      this.loadOrders();
      // it is followed at the top of the page
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    this.stream.events.pipe(takeUntilDestroyed()).subscribe(event => this.end(event.orderId, event.status));
    inject(OrderTracker).settled.pipe(takeUntilDestroyed()).subscribe(order => this.end(order.id, order.status, order.cancellationReason));
    this.stream.recovered.pipe(takeUntilDestroyed()).subscribe(() => this.catchUp());
    // the first list was asked for before the stream was there: an order may have ended in between
    effect(() => {
      const pending = this.current().some(order => order.status === 'PENDING');
      if (pending && this.stream.state() === 'live' && !this.askedWhileLive) untracked(() => this.catchUp());
    });
  }

  private catchUp(): void {
    this.loadProducts();
    this.loadOrders(this.page);
    // an order that ended meanwhile may be on another page of the list
    this.current().filter(order => order.status === 'PENDING').forEach(({ id }) =>
      this.orderService.getOrderById(id).pipe(take(1)).subscribe({ next: o => this.end(o.id, o.status, o.cancellationReason), error: () => {} }));
  }

  protected loadOrders(page = 0): void {
    this.page = page;
    this.askedWhileLive = this.stream.state() === 'live';
    this.orders.load(this.orderService.getMyOrders(page, PAGE_SIZE));
  }

  private loadProducts(): void {
    this.products.load(this.productService.getAll());
  }

  private end(id: number, status: string, reason?: string): void {
    if (reason) this.reasons.update(reasons => new Map(reasons).set(id, reason));
    if (status === 'PENDING' || this.ended().get(id) === status) return;
    this.ended.update(ended => new Map(ended).set(id, status));
    // its stock is taken now, or given back
    this.loadProducts();
  }

  protected setQuantity(product: ProductDto, quantity: number): void {
    this.quantities.update(all => ({ ...all, [product.id]: quantity }));
  }

  protected dismiss(id: number): void {
    this.dismissed.add(id);
    this.followed.update(list => list.filter(order => order.id !== id));
  }

  protected addToCart(product: ProductDto): void {
    this.cart.addItem(product.name, this.quantities()[product.id] ?? 1, product.price).pipe(take(1)).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: 'Added to cart', detail: product.name, life: 2000 });
        this.cart.cartVisible.set(true);
      },
      error: err => handleHttpError(err, this.messages, 'Could not add to cart')
    });
  }

  protected buyNow(product: ProductDto): void {
    this.buying.set(product.name);
    this.checkout.start([{ productName: product.name, quantity: this.quantities()[product.id] ?? 1, price: product.price }], false);
  }

  protected isStarting(product: ProductDto): boolean {
    return this.checkout.starting() && this.buying() === product.name;
  }

  /** why this product's payment could not be set up; the cart shows its own */
  protected errorOf(product: ProductDto): string | null {
    const error = this.checkout.startError();
    return error && !error.fromCart && error.items[0].productName === product.name ? error.message : null;
  }
}
