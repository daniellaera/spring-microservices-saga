import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, catchError, map, of, switchMap } from 'rxjs';

/** What a panel needs to know about its block. */
export interface BlockState {
  readonly data: Signal<unknown>;
  readonly loading: Signal<boolean>;
  readonly failed: Signal<boolean>;
  reload(): void;
}

/**
 * One block of a page and the request behind it. The latest request wins; until it answers, and if it fails, the
 * block keeps what it had. Create it where inject() works.
 */
export class Block<T> implements BlockState {
  readonly data = signal<T | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);

  private requests = new Subject<Observable<T>>();
  private latest: Observable<T> | null = null;

  constructor() {
    this.requests.pipe(
      switchMap(request => request.pipe(
        map(data => ({ data })),
        catchError(() => of(null))
      )),
      takeUntilDestroyed(inject(DestroyRef))
    ).subscribe(answer => {
      this.loading.set(false);
      this.failed.set(answer === null);
      if (answer) this.data.set(answer.data);
    });
  }

  load(request: Observable<T>): void {
    this.latest = request;
    this.loading.set(true);
    this.requests.next(request);
  }

  reload(): void {
    if (this.latest) this.load(this.latest);
  }
}
