import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { NgStyle } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subject, merge, takeUntil } from 'rxjs';
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { SelectModule } from 'primeng/select';
import { InputNumberModule } from 'primeng/inputnumber';
import { SkeletonModule } from 'primeng/skeleton';
import { MessageService } from 'primeng/api';
import { AuthService } from '../../core/services/auth.service';
import { CartService } from '../../core/services/cart.service';
import { CheckoutService } from '../../core/services/checkout.service';
import { ADMIN_STREAM, OrderStreamService } from '../../core/services/order-stream.service';
import { OrderTracker } from '../../core/services/order-tracker.service';
import { OrderDto, OrderService } from '../../core/services/order.service';
import { ProductDto, ProductService } from '../../core/services/product.service';
import { handleHttpError } from '../../core/utils/error-handler.util';
import { placedAt } from '../../shared/format';
import { DateTimePipe, MoneyPipe } from '../../shared/format.pipes';
import { OrderStatusComponent } from '../../shared/order-status.component';

@Component({
  selector: 'app-dashboard',
  imports: [
    NgStyle, FormsModule, RouterModule, TableModule, ButtonModule, CardModule, SelectModule, InputNumberModule,
    SkeletonModule, MoneyPipe, DateTimePipe, OrderStatusComponent
  ],
  templateUrl: './dashboard.component.html'
})
export class DashboardComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  private authService = inject(AuthService);
  private orderService = inject(OrderService);
  private productService = inject(ProductService);
  private messageService = inject(MessageService);
  private cartService = inject(CartService);
  private stream = inject(OrderStreamService);
  private tracker = inject(OrderTracker);
  checkout = inject(CheckoutService);

  isAdmin = this.authService.isAdmin;
  currentEmail = this.authService.currentEmail;
  placedAt = placedAt;

  orders: OrderDto[] = [];
  products: ProductDto[] = [];
  loading = true;

  currentPage = 0;
  totalPages = 0;
  totalElements = 0;
  hasNext = false;
  hasPrevious = false;

  // place order form
  selectedProduct = signal<ProductDto | null>(null);
  quantity = signal(1);
  estimatedTotal = computed(() => (this.selectedProduct()?.price ?? 0) * this.quantity());
  // the field doesn't clamp to the stock: an order over it is blocked, so the amount is always what is shown
  exceedsStock = computed(() => {
    const product = this.selectedProduct();
    return !!product && this.quantity() > product.quantity;
  });
  canOrder = computed(() => !!this.selectedProduct() && this.quantity() >= 1 && !this.exceedsStock());

  ngOnInit(): void {
    if (this.isAdmin()) this.stream.start(ADMIN_STREAM);
    this.loadProducts();
    this.loadOrders(0);

    this.checkout.placed.pipe(takeUntil(this.destroy$)).subscribe(order => {
      this.quantity.set(1);
      this.orders = [order, ...this.orders];
      this.totalElements++;
      this.loadProducts();
    });
    merge(this.stream.events, this.tracker.settled).pipe(takeUntil(this.destroy$)).subscribe(update => {
      const id = 'orderId' in update ? update.orderId : update.id;
      this.orders = this.orders.map(o => o.id === id ? { ...o, status: update.status } : o);
    });
    this.stream.recovered.pipe(takeUntil(this.destroy$)).subscribe(() => this.loadOrders(this.currentPage));
  }

  ngOnDestroy(): void {
    if (this.isAdmin()) this.stream.stop();
    this.destroy$.next();
    this.destroy$.complete();
  }

  addToCart(product: ProductDto): void {
    if (!this.canOrder()) return;
    this.cartService.addItem(product.name, this.quantity(), product.price).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Added to cart', detail: product.name, life: 2000 });
        this.cartService.cartVisible.set(true);
      },
      error: err => handleHttpError(err, this.messageService, 'Could not add to cart')
    });
  }

  buyNow(): void {
    const product = this.selectedProduct();
    if (!product || !this.canOrder()) return;
    this.checkout.start([{ productName: product.name, quantity: this.quantity(), price: product.price }], false);
  }

  loadOrders(page = 0): void {
    const request = this.isAdmin() ? this.orderService.getAllOrders(page) : this.orderService.getMyOrders(page);
    request.pipe(takeUntil(this.destroy$)).subscribe({
      next: data => {
        this.orders = data.content;
        this.currentPage = data.currentPage;
        this.totalPages = data.totalPages;
        this.totalElements = data.totalElements;
        this.hasNext = data.hasNext;
        this.hasPrevious = data.hasPrevious;
        this.loading = false;
      },
      error: err => {
        this.loading = false;
        handleHttpError(err, this.messageService, 'Could not load orders');
      }
    });
  }

  loadProducts(): void {
    this.productService.getAll().pipe(takeUntil(this.destroy$)).subscribe({
      next: products => {
        this.products = products.filter(p => p.quantity > 0);
        // keep the selected product, with its fresh stock, while it is in stock; else the first one in stock
        const selected = this.selectedProduct();
        this.selectedProduct.set(this.products.find(p => p.name === selected?.name) ?? this.products[0] ?? null);
      },
      error: err => handleHttpError(err, this.messageService, 'Could not load products')
    });
  }

  prevPage(): void {
    if (this.hasPrevious) this.loadOrders(this.currentPage - 1);
  }

  nextPage(): void {
    if (this.hasNext) this.loadOrders(this.currentPage + 1);
  }

  goToPage(page: number): void {
    this.loadOrders(page);
  }
}
