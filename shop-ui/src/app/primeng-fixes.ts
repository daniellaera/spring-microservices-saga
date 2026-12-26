import { AutoFocus } from 'primeng/autofocus';

/**
 * PrimeNG 21 leaves the native autofocus attribute on every p-button that does not say [autofocus]="false": on a page
 * load the browser then focused one of them, and scrolled to it. Undefined has to mean no.
 */
export function fixAutofocus(): void {
  const check = AutoFocus.prototype.onAfterContentChecked;
  AutoFocus.prototype.onAfterContentChecked = function (this: AutoFocus): void {
    this.autofocus ??= false;
    check.call(this);
  };
}
