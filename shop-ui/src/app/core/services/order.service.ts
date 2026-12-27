import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

export interface OrderItemDto {
  id: number;
  productName: string;
  quantity: number;
  price: number;
  totalAmount: number;
}

export interface OrderDto {
  id: number;
  productName: string;
  quantity: number;
  price: number;
  totalAmount: number;
  status: string;
  userEmail: string;
  // UTC without an offset (as the API has always sent it); placedAt is the same instant with its Z
  createdAt: string;
  placedAt?: string;
  paymentIntentId?: string;
  items: OrderItemDto[];
  // why inventory-service rejected it; absent otherwise
  cancellationReason?: string;
}

export interface PagedResponse<T> {
  content: T[];
  currentPage: number;
  totalPages: number;
  totalElements: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface OrderItemInput {
  productName: string;
  quantity: number;
  price: number;
}

// GET /orders' and GET /orders/export's filters; from is included, to is not
export interface OrderFilter {
  status?: string;
  q?: string;
  from?: string;
  to?: string;
  sort?: string;
}

@Injectable({ providedIn: 'root' })
export class OrderService {
  constructor(private http: HttpClient) {}

  getMyOrders(page = 0, size = 10): Observable<PagedResponse<OrderDto>> {
    return this.http.get<PagedResponse<OrderDto>>(`/orders/my?page=${page}&size=${size}`);
  }

  getAllOrders(page = 0, size = 10, filter: OrderFilter = {}): Observable<PagedResponse<OrderDto>> {
    return this.http.get<PagedResponse<OrderDto>>('/orders', { params: filterParams(filter).set('page', page).set('size', size) });
  }

  /** The filtered orders as CSV; the server stops at its limit and says so. */
  exportOrders(filter: OrderFilter): Observable<{ csv: Blob; truncated: boolean }> {
    return this.http.get('/orders/export', { params: filterParams(filter), responseType: 'blob', observe: 'response' }).pipe(
      map(response => ({ csv: response.body!, truncated: response.headers.get('X-Export-Truncated') === 'true' }))
    );
  }

  createOrder(items: OrderItemInput[], paymentIntentId: string = ''): Observable<OrderDto> {
    return this.http.post<OrderDto>('/orders', { items, paymentIntentId });
  }

  getOrderById(orderId: number): Observable<OrderDto> {
    return this.http.get<OrderDto>(`/orders/${orderId}`);
  }
}

function filterParams(filter: OrderFilter): HttpParams {
  return Object.entries(filter).reduce((params, [name, value]) => value ? params.set(name, value) : params, new HttpParams());
}
