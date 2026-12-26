import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output } from '@angular/core';
import { SagaStats } from '../../core/services/dashboard.service';
import { elementWidth } from '../../shared/element-width';
import { count, day, duration } from '../../shared/format';
import { StepKey, sagaLayout } from './saga-layout';

const NAMES: Record<StepKey, string> = {
  placed: 'Order placed', stockReserved: 'Stock reserved', paid: 'Payment confirmed', confirmed: 'Confirmed',
  stockRejected: 'Out of stock', paymentFailed: 'Payment failed', stockReleased: 'Stock released',
  refunded: 'Payment refunded', cancelled: 'Cancelled'
};

/** The saga of the period's orders as a flow: how many reached each step, and how many went back. */
@Component({
  selector: 'app-saga-flow',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './saga-flow.component.scss',
  template: `
    <p class="times">
      @if (stats().duration; as time) {
        @if (time.orders) {
          Half of the orders are finished within <b class="num">{{ duration(time.medianSeconds) }}</b>,
          95&nbsp;% within <b class="num">{{ duration(time.p95Seconds) }}</b>.
        } @else { {{ stats().steps.placed ? 'No order of the period is finished yet.' : 'No orders in this period.' }} }
      }
      @if (stats().inProgress) {
        <button type="button" class="link" (click)="picked.emit('inProgress')">{{ count(stats().inProgress) }} in progress</button>
      }
    </p>
    <div class="flow" [style.height.px]="layout().height">
      @if (layout().width) {
        <svg [attr.width]="layout().width" [attr.height]="layout().height" aria-hidden="true">
          @for (line of layout().lines; track $index) {
            <path [class]="line.kind" [class.unused]="!line.width" [attr.d]="line.path" [attr.stroke-width]="line.width || 1.5" />
          }
          @for (arrow of layout().arrows; track arrow) { <path class="arrow" [attr.d]="arrow" /> }
        </svg>
      }
      @for (step of layout().steps; track step.key) {
        <button type="button" [attr.data-step]="step.key" [class.end]="step.align === 'end'" [class.back]="isBack(step.key)"
                [style.top.px]="step.y" [style.left.px]="step.align === 'start' ? step.x : null"
                [style.right.px]="step.align === 'end' ? layout().width - step.x : null"
                [title]="hint(step.key)" (click)="picked.emit(step.key)">
          <b class="num">{{ count(numbers()[step.key]) }}</b> <span>{{ names[step.key] }}</span>
        </button>
      }
    </div>
    @if (stats().stockData.missing; as missing) {
      <p class="note">
        For {{ count(missing) }} older {{ missing === 1 ? 'order' : 'orders' }} it was not recorded whether the stock or the
        payment failed: {{ missing === 1 ? 'it is' : 'they are' }} in neither “Out of stock” nor “Payment failed”.
        @if (stats().stockData.completeFrom; as since) { The data is complete since {{ day(since) }}. }
      </p>
    }
  `
})
export class SagaFlowComponent {
  readonly stats = input.required<SagaStats>();
  /** the step a live event just belonged to; a new object for each event */
  readonly pulse = input<{ step: StepKey } | null>(null);
  readonly picked = output<StepKey | 'inProgress'>();

  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private width = elementWidth();
  protected readonly layout = computed(() => sagaLayout(this.stats(), this.width()));
  protected readonly numbers = computed((): Record<StepKey, number> => ({ ...this.stats().steps, ...this.stats().branches }));
  protected readonly names = NAMES;
  protected readonly count = count;
  protected readonly day = day;
  protected readonly duration = duration;

  constructor() {
    effect(() => {
      const pulse = this.pulse();
      if (!pulse || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      this.host.querySelector(`[data-step=${pulse.step}]`)
        ?.animate?.([{ background: 'var(--shop-accent-soft)' }, { background: 'transparent' }], { duration: 1600, easing: 'ease-out' });
    });
  }

  protected isBack(step: StepKey): boolean {
    return step in this.stats().branches;
  }

  protected hint(step: StepKey): string {
    return ['placed', 'confirmed', 'cancelled'].includes(step) ? 'Show these orders below' : 'Show these events in the audit trail';
  }
}
