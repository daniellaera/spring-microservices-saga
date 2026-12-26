import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

export interface PeriodFigures {
  from: string;
  to: string;
  placed: number;
  confirmed: number;
  cancelled: number;
  pending: number;
  revenue: number;
  /** confirmed / (confirmed + cancelled), 0 to 1; null while no order is finished */
  confirmationRate: number | null;
  averageOrderValue: number | null;
  /** confirmed orders of before amounts were stored: they count as 0 in the revenue */
  confirmedWithoutAmount: number;
}

export interface Bucket {
  start: string;
  revenue: number;
  confirmed: number;
  cancelled: number;
  pending: number;
}

export interface TopProduct {
  productName: string;
  units: number;
  revenue: number;
}

export interface StuckOrder {
  id: number;
  userEmail: string | null;
  totalAmount: number | null;
  placedAt: string;
}

/** GET /orders/stats, from order-service */
export interface OrderStats {
  zone: string;
  bucket: 'HOUR' | 'DAY';
  current: PeriodFigures;
  previous: PeriodFigures;
  series: Bucket[];
  topProducts: TopProduct[];
  stuckOrders: { count: number; oldest: StuckOrder[] };
}

export interface Incident {
  eventId: number;
  eventType: string;
  orderId: number | null;
  recordedAt: string;
}

/** GET /audit/stats, from audit-trail-service: every number is a number of orders */
export interface SagaStats {
  from: string;
  to: string;
  steps: { placed: number; stockReserved: number; paid: number; confirmed: number };
  branches: { stockRejected: number; paymentFailed: number; stockReleased: number; refunded: number; cancelled: number };
  inProgress: number;
  duration: { orders: number; medianSeconds: number | null; p95Seconds: number | null };
  stockData: { missing: number; completeFrom: string | null };
  incidents: { count: number; latest: Incident[] };
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private http = inject(HttpClient);

  /** Days and hours are those of the browser's time zone. */
  orderStats(from: string, to: string): Observable<OrderStats> {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return this.http.get<OrderStats>('/orders/stats', { params: { from, to, zone } }).pipe(
      map(stats => complete(stats, !!stats?.current && !!stats.previous && !!stats.stuckOrders
        && Array.isArray(stats.series) && Array.isArray(stats.topProducts)))
    );
  }

  sagaStats(from: string, to: string): Observable<SagaStats> {
    return this.http.get<SagaStats>('/audit/stats', { params: { from, to } }).pipe(
      map(stats => complete(stats, !!stats?.steps && !!stats.branches && !!stats.duration && !!stats.stockData
        && Array.isArray(stats.incidents?.latest)))
    );
  }
}

// An answer of another shape (a proxy's, an older service's) is a failure, not a page of zeros
function complete<T>(answer: T, hasAll: boolean): T {
  if (!hasAll) throw new Error('unexpected answer');
  return answer;
}
