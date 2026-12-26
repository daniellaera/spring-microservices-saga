import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { BlockState } from './block';

/** A block of a page with its heading, and its own loading and error state: one failing leaves the others alone. */
@Component({
  selector: 'app-panel',
  imports: [ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; min-width: 0; }
    .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.25rem 1rem; margin-bottom: 0.75rem; }
    h2 { margin: 0; font-size: 1.15rem; font-weight: 600; }
    .failed { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.75rem; margin: 0; color: var(--shop-bad); }
    .waiting { min-height: var(--panel-height, 8rem); border-radius: var(--shop-radius); background: var(--shop-line); opacity: 0.5; animation: wait 1.2s ease-in-out infinite alternate; }
    @keyframes wait { to { opacity: 0.25; } }
    .stale { opacity: 0.6; }
  `,
  template: `
    <div class="head">
      <h2>{{ heading() }}</h2>
      <ng-content select="[aside]" />
    </div>
    @if (block().failed()) {
      <p class="failed" role="alert">
        {{ block().data() ? 'Could not refresh ' + what() + ': these are the last ones loaded.' : 'Could not load ' + what() + '.' }}
        <p-button label="Retry" icon="pi pi-refresh" size="small" [text]="true" [loading]="block().loading()"
                  [ariaLabel]="'Retry: ' + what()" (onClick)="block().reload()" />
      </p>
    }
    @if (block().data()) {
      <div [class.stale]="block().failed()"><ng-content /></div>
    } @else if (!block().failed()) {
      <div class="waiting" role="status" [attr.aria-label]="'Loading ' + what()"></div>
    }
  `
})
export class PanelComponent {
  readonly heading = input.required<string>();
  /** what it shows, as in "Could not load …" */
  readonly what = input.required<string>();
  readonly block = input.required<BlockState>();
}
