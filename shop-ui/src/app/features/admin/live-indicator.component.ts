import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { OrderStreamService } from '../../core/services/order-stream.service';
import { time } from '../../shared/format';

@Component({
  selector: 'app-live-indicator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    span { display: inline-flex; align-items: center; gap: 0.4rem; color: var(--shop-muted); white-space: nowrap; }
    i { width: 8px; height: 8px; border-radius: 50%; background: var(--shop-good-mark); }
    .waiting i { border: 2px solid var(--shop-warn-mark); background: none; }
    .offline { color: var(--shop-bad); }
    .offline i { border-radius: 0; background: var(--shop-bad-mark); }
  `,
  template: `<span role="status" data-testid="live" [class]="look().css"><i aria-hidden="true"></i>{{ look().text }}</span>`
})
export class LiveIndicatorComponent {
  private stream = inject(OrderStreamService);
  protected readonly look = computed(() => ({
    live: { css: 'live', text: 'Live' },
    connecting: { css: 'waiting', text: 'Connecting' },
    reconnecting: { css: 'waiting', text: 'Reconnecting' },
    offline: { css: 'offline', text: `Offline since ${time(this.stream.lostAt())}` }
  })[this.stream.state()]);
}
