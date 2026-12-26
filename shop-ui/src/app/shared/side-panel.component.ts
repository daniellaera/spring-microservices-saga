import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, untracked } from '@angular/core';
import { DrawerModule } from 'primeng/drawer';

/**
 * A panel at the right edge: PrimeNG's drawer, which keeps the focus inside while it is open, and what it lacks: it
 * says that it is a dialog, takes the focus, and gives it back to where it was.
 */
@Component({
  selector: 'app-side-panel',
  imports: [DrawerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-drawer [visible]="open()" (visibleChange)="$event || closed.emit()" position="right" [header]="heading()"
              ariaCloseLabel="Close" [pt]="attributes()" [style]="{ width: 'min(' + width() + ', 100vw)' }" (onShow)="takeFocus()">
      <ng-content />
    </p-drawer>
  `
})
export class SidePanelComponent {
  readonly open = input.required<boolean>();
  readonly heading = input.required<string>();
  readonly width = input('480px');
  readonly closed = output<void>();

  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private cameFrom: HTMLElement | null = null;

  protected readonly attributes = computed(() => ({
    root: { role: 'dialog', 'aria-modal': 'true', 'aria-label': this.heading() }
  }));

  constructor() {
    effect(() => {
      if (this.open()) {
        this.cameFrom = document.activeElement as HTMLElement | null;
      } else if (this.cameFrom) {
        const target = this.cameFrom;
        this.cameFrom = null;
        // once the drawer has let go; not when something else, like the payment dialog, has the focus by then
        untracked(() => setTimeout(() => {
          if (!document.activeElement || document.activeElement === document.body || this.host.contains(document.activeElement)) {
            target.focus({ preventScroll: true });
          }
        }));
      }
    });
  }

  protected takeFocus(): void {
    setTimeout(() => this.host.querySelector<HTMLElement>('.p-drawer button')?.focus());
  }
}
