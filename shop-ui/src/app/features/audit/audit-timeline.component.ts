import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CardModule } from 'primeng/card';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { Observable, Subject, catchError, of, switchMap, takeUntil, tap } from 'rxjs';
import { AuditEventDto, AuditService } from '../../core/services/audit.service';
import { SagaTimelineComponent } from '../../shared/saga-timeline.component';

/**
 * One order's saga, oldest first, from audit-trail-service: ORDER_CREATED, STOCK_DEDUCTED, PAYMENT_*, then ORDER_*
 * or the compensation (STOCK_RESTORED, PAYMENT_REFUNDED). Times are shown in the browser's time zone.
 */
@Component({
  selector: 'app-audit-timeline',
  standalone: true,
  imports: [
    FormsModule, RouterLink, CardModule, ButtonModule, InputTextModule, ProgressSpinnerModule, SagaTimelineComponent
  ],
  templateUrl: './audit-timeline.component.html'
})
export class AuditTimelineComponent implements OnInit, OnDestroy {
  private auditService = inject(AuditService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroy$ = new Subject<void>();

  orderId = signal<number | null>(null);
  events = signal<AuditEventDto[]>([]);
  loading = signal(true);
  failed = signal(false);
  invalid = signal(false);
  otherOrder = '';

  ngOnInit(): void {
    // A failed request is caught inside the switchMap: opening another order (same component) still loads it
    this.route.paramMap.pipe(
      tap(() => {
        this.loading.set(true);
        this.failed.set(false);
        this.invalid.set(false);
      }),
      switchMap(params => this.load(params.get('orderId'))),
      takeUntil(this.destroy$)
    ).subscribe(events => {
      this.events.set(events ?? []);
      this.failed.set(events === null && !this.invalid());
      this.loading.set(false);
    });
  }

  // null when there is nothing to show: not an order id (no request), or the request failed
  private load(param: string | null): Observable<AuditEventDto[] | null> {
    if (!param || !/^\d+$/.test(param)) {
      this.orderId.set(null);
      this.invalid.set(true);
      return of(null);
    }
    this.orderId.set(Number(param));
    return this.auditService.getTimeline(Number(param)).pipe(catchError(() => of(null)));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  openOtherOrder(): void {
    const id = this.otherOrder.trim();
    if (/^\d+$/.test(id)) {
      this.otherOrder = '';
      this.router.navigate(['/audit/orders', Number(id)]);
    }
  }
}
