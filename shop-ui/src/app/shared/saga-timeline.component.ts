import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { TimelineModule } from 'primeng/timeline';
import { AuditEventDto } from '../core/services/audit.service';
import {
  AuditSeverity, auditSeverity, cancellationReasonOf, eventInstant, formatDuration, isCompensation, sagaSummary, sinceStartMs
} from '../features/audit/audit-events';

/** The events of one order's saga, oldest first: on its own page, and in the details of an order. */
@Component({
  selector: 'app-saga-timeline',
  imports: [DatePipe, ButtonModule, TagModule, TimelineModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    .summary { margin-bottom: 1.25rem; }
    .quiet { color: var(--shop-muted); }
    .event { padding-bottom: 0.75rem; }
    .when { margin-top: 0.25rem; }
    .marker { width: 12px; height: 12px; border-radius: 50%; background: var(--shop-accent); }
    .marker.success { background: var(--shop-good-mark); }
    .marker.warn { background: var(--shop-warn-mark); }
    .marker.danger { background: var(--shop-bad-mark); }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; }
    :host ::ng-deep .p-timeline-event-opposite { display: none; }
  `,
  template: `
    @if (summary(); as s) {
      <div class="row summary" data-testid="timeline-summary">
        <p-tag [value]="s.outcome.replace('_', ' ')" [severity]="outcomeSeverity()" data-testid="timeline-outcome" />
        @if (s.compensated) { <p-tag value="COMPENSATED" severity="warn" data-testid="timeline-compensated" /> }
        <span class="quiet">{{ events().length }} events in {{ formatDuration(s.durationMs) }}</span>
      </div>
    }
    <p-timeline [value]="events()" align="left">
      <ng-template #marker let-event><span class="marker" [class]="severity(event.eventType)"></span></ng-template>
      <ng-template #content let-event>
        <div class="event" data-testid="timeline-event">
          <div class="row">
            <p-tag [value]="event.eventType" [severity]="severity(event.eventType)" data-testid="timeline-event-type" />
            @if (isCompensation(event.eventType)) { <span class="quiet">compensation</span> }
            <span class="quiet">{{ event.serviceName }}</span>
          </div>
          <div class="when num">
            <!-- in the browser's time zone -->
            <time [attr.datetime]="instantOf(event)" data-testid="timeline-event-time">{{ instantOf(event) | date:'yyyy-MM-dd HH:mm:ss.SSS' }}</time>
            <span class="quiet" data-testid="timeline-event-offset">&ngsp;{{ sinceStart(event) }}</span>
          </div>
          @if (reasonOf(event); as reason) { <div data-testid="timeline-event-reason">Reason: <code>{{ reason }}</code></div> }
          <p-button [text]="true" size="small" [label]="expanded().has(event.id) ? 'Hide payload' : 'Payload'"
                    [icon]="expanded().has(event.id) ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" (onClick)="toggle(event)" />
          @if (expanded().has(event.id)) { <pre class="inset">{{ formatPayload(event.payload) }}</pre> }
        </div>
      </ng-template>
    </p-timeline>
  `
})
export class SagaTimelineComponent {
  readonly events = input.required<AuditEventDto[]>();

  protected readonly summary = computed(() => this.events().length ? sagaSummary(this.events()) : null);
  protected readonly outcomeSeverity = computed((): AuditSeverity =>
    ({ CONFIRMED: 'success', CANCELLED: 'danger', IN_PROGRESS: 'info' } as const)[this.summary()!.outcome]);
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());

  protected readonly severity = auditSeverity;
  protected readonly isCompensation = isCompensation;
  protected readonly instantOf = eventInstant;
  protected readonly reasonOf = cancellationReasonOf;
  protected readonly formatDuration = formatDuration;

  protected toggle(event: AuditEventDto): void {
    this.expanded.update(expanded => {
      const next = new Set(expanded);
      if (!next.delete(event.id)) next.add(event.id);
      return next;
    });
  }

  protected sinceStart(event: AuditEventDto): string {
    const first = this.events()[0];
    return first === event ? 'start' : `+${formatDuration(sinceStartMs(first, event))}`;
  }

  protected formatPayload(payload: string): string {
    try {
      return JSON.stringify(JSON.parse(payload), null, 2);
    } catch {
      return payload;
    }
  }
}
