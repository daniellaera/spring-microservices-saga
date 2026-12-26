import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { SseParser } from './sse-parser';

/** order-update: one of the customer's own orders. The other two: any order, on the admins' stream. */
export interface OrderStreamEvent {
  name: 'order-update' | 'order-placed' | 'order-status-changed';
  orderId: number;
  status: string;
  userEmail: string | null;
  totalAmount?: number | null;
  placedAt?: string | null;
}

export type StreamState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export const CUSTOMER_STREAM = '/orders/stream';
export const ADMIN_STREAM = '/orders/stream/all';

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
// a connection that lasted this long was a working one: the next retry starts from the shortest wait again
const STABLE_AFTER_MS = 5000;
const OFFLINE_AFTER_MS = 15_000;
// the server sends a comment every 25 s: with nothing for this long, the connection is dead though it looks open
const SILENT_AFTER_MS = 60_000;
// over HTTP/1.1 a browser opens about six connections to a host, for all its tabs together: a tab nobody has looked at
// for this long gives its connection back, or the seventh tab would wait forever
const RELEASE_HIDDEN_AFTER_MS = 60_000;

/**
 * The live connection to order-service, one for the whole app. It reconnects by itself, waiting longer each time,
 * with a fresh token when the old one has expired (fetch does not go through the interceptor that refreshes).
 * A hidden tab lets go of it, and catches up when it is looked at again.
 */
@Injectable({ providedIn: 'root' })
export class OrderStreamService {
  private auth = inject(AuthService);
  private zone = inject(NgZone);

  readonly state = signal<StreamState>('connecting');
  /** when the connection was lost; null while it is there */
  readonly lostAt = signal<Date | null>(null);

  readonly events = new Subject<OrderStreamEvent>();
  /** live again after an interruption: events were missed, so whatever is on screen has to be loaded again */
  readonly recovered = new Subject<void>();

  private path: string | null = null;
  private attempt: AbortController | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private silence: ReturnType<typeof setTimeout> | null = null;
  private hidden: ReturnType<typeof setTimeout> | null = null;
  private released = false;
  private failures = 0;

  constructor() {
    window.addEventListener('online', () => this.reconnectNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.releaseSoon();
        return;
      }
      this.keep();
      if (this.released) {
        this.released = false;
        this.connect();
      } else if (this.lostAt()) {
        this.reconnectNow();
      }
    });
  }

  start(path: string): void {
    if (this.path === path) return;
    this.stop();
    this.path = path;
    this.connect();
    if (document.visibilityState === 'hidden') this.releaseSoon();
  }

  stop(): void {
    this.path = null;
    this.failures = 0;
    this.released = false;
    this.keep();
    this.clearTimers();
    this.attempt?.abort();
    this.attempt = null;
    this.state.set('connecting');
    this.lostAt.set(null);
  }

  private releaseSoon(): void {
    this.hidden ??= setTimeout(() => {
      this.hidden = null;
      if (!this.path) return;
      this.released = true;
      this.clearTimers();
      const attempt = this.attempt;
      this.attempt = null;
      attempt?.abort();
      this.zone.run(() => {
        this.state.set('reconnecting');
        this.lostAt.update(since => since ?? new Date());
      });
    }, RELEASE_HIDDEN_AFTER_MS);
  }

  private keep(): void {
    if (this.hidden) clearTimeout(this.hidden);
    this.hidden = null;
  }

  private reconnectNow(): void {
    if (this.path && this.state() !== 'live' && this.retry) {
      this.connect();
    }
  }

  private async connect(): Promise<void> {
    this.clearTimers();
    const attempt = new AbortController();
    this.attempt = attempt;
    let openedAt = 0;
    try {
      const token = await this.freshToken();
      if (attempt.signal.aborted || !this.path) return;
      const response = await fetch(this.path, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream', 'Cache-Control': 'no-cache' },
        signal: attempt.signal
      });
      if (response.status === 401) await firstValueFrom(this.auth.refresh());
      if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
        throw new Error(`stream answered ${response.status}`);
      }
      openedAt = Date.now();
      this.opened();
      await this.read(response.body, attempt);
    } catch {
      // whatever it was, the answer is the same: try again
    }
    if (!attempt.signal.aborted || attempt === this.attempt) {
      this.lost(openedAt > 0 && Date.now() - openedAt > STABLE_AFTER_MS);
    }
  }

  private async read(body: ReadableStream<Uint8Array>, attempt: AbortController): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    for (;;) {
      this.expectSomethingSoon(attempt);
      const { done, value } = await reader.read();
      if (done) return;
      for (const event of parser.push(decoder.decode(value, { stream: true }))) {
        this.publish(event.name, event.data);
      }
    }
  }

  private publish(name: string, data: string): void {
    let update: OrderStreamEvent;
    try {
      update = { ...JSON.parse(data), name };
    } catch {
      return;
    }
    this.zone.run(() => this.events.next(update));
  }

  private opened(): void {
    this.zone.run(() => {
      const interrupted = this.lostAt() !== null;
      this.state.set('live');
      this.lostAt.set(null);
      if (interrupted) this.recovered.next();
    });
  }

  private lost(wasStable: boolean): void {
    if (!this.path) return;
    this.clearTimers();
    this.failures = wasStable ? 1 : this.failures + 1;
    this.zone.run(() => {
      const since = this.lostAt() ?? new Date();
      this.lostAt.set(since);
      this.state.set(!navigator.onLine || Date.now() - since.getTime() >= OFFLINE_AFTER_MS ? 'offline' : 'reconnecting');
    });
    // up to 20 % later, so that every browser does not come back in the same instant after a restart
    const wait = Math.min(FIRST_RETRY_MS * 2 ** (this.failures - 1), MAX_RETRY_MS) * (1 + Math.random() * 0.2);
    this.retry = setTimeout(() => this.connect(), wait);
  }

  private expectSomethingSoon(attempt: AbortController): void {
    if (this.silence) clearTimeout(this.silence);
    this.silence = setTimeout(() => attempt.abort(), SILENT_AFTER_MS);
  }

  private clearTimers(): void {
    if (this.retry) clearTimeout(this.retry);
    if (this.silence) clearTimeout(this.silence);
    this.retry = this.silence = null;
  }

  private async freshToken(): Promise<string | null> {
    if (this.auth.isTokenExpired()) {
      await firstValueFrom(this.auth.refresh());
    }
    return this.auth.getToken();
  }
}
