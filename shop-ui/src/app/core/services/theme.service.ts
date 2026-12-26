import { Injectable, signal } from '@angular/core';

const DARK_CLASS = 'my-app-dark';

/** Light or dark. index.html has already put the saved choice on <html>, before the first paint. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly dark = signal(document.documentElement.classList.contains(DARK_CLASS));

  toggle(): void {
    this.dark.update(dark => !dark);
    document.documentElement.classList.toggle(DARK_CLASS, this.dark());
    localStorage.setItem('theme', this.dark() ? 'dark' : 'light');
  }
}
