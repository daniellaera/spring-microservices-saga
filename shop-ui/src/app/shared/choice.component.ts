import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

let groups = 0;

/** One of a few: a group of radio buttons that looks like one control. */
@Component({
  selector: 'app-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    fieldset { display: inline-flex; min-width: 0; margin: 0; padding: 0; border: 1px solid var(--shop-line-strong); border-radius: var(--shop-radius); background: var(--shop-panel); }
    label { position: relative; display: block; cursor: pointer; }
    input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    span { display: flex; align-items: center; height: 32px; padding: 0 0.85rem; border-radius: 3px; color: var(--shop-muted); font-weight: 500; white-space: nowrap; }
    label:hover span { color: var(--shop-text); }
    input:checked + span { background: var(--shop-accent); color: var(--shop-on-accent); }
    input:focus-visible + span { outline: 2px solid var(--shop-accent); outline-offset: 2px; }
    @media (max-width: 480px) { span { padding: 0 0.65rem; } }
    @media (pointer: coarse) { span { height: 44px; } }
  `,
  template: `
    <fieldset>
      <legend class="visually-hidden">{{ label() }}</legend>
      @for (option of options(); track option.value) {
        <label>
          <input type="radio" [name]="name" [value]="option.value" [checked]="option.value === value()"
                 (change)="changed.emit(option.value)" />
          <span>{{ option.label }}</span>
        </label>
      }
    </fieldset>
  `
})
export class ChoiceComponent {
  readonly label = input.required<string>();
  readonly options = input.required<{ value: string; label: string }[]>();
  readonly value = input.required<string>();
  readonly changed = output<string>();
  protected readonly name = `choice-${++groups}`;
}
