import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TagModule } from 'primeng/tag';

const LOOK: Record<string, { label: string; icon: string; severity: 'success' | 'warn' | 'danger' }> = {
  CONFIRMED: { label: 'Confirmed', icon: 'pi pi-check', severity: 'success' },
  PENDING: { label: 'Pending', icon: 'pi pi-clock', severity: 'warn' },
  CANCELLED: { label: 'Cancelled', icon: 'pi pi-times', severity: 'danger' }
};

/** An order's status: a word and an icon, so that the colour is never the only sign. */
@Component({
  selector: 'app-order-status',
  imports: [TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p-tag [value]="look().label" [icon]="look().icon" [severity]="look().severity" />`
})
export class OrderStatusComponent {
  status = input.required<string>();
  protected look = computed(() => LOOK[this.status()] ?? { label: this.status(), icon: '', severity: 'warn' as const });
}
