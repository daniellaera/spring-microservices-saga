import { DestroyRef, ElementRef, Signal, afterNextRender, inject, signal } from '@angular/core';

/** The component's own width in pixels, kept up to date: the charts are drawn 1:1 and never scale their text. */
export function elementWidth(): Signal<number> {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const destroyRef = inject(DestroyRef);
  const width = signal(0);
  afterNextRender(() => {
    width.set(host.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => width.set(host.clientWidth));
    observer.observe(host);
    destroyRef.onDestroy(() => observer.disconnect());
  });
  return width.asReadonly();
}
