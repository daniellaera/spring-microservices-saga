import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { ADMIN_STREAM, OrderStreamEvent, OrderStreamService } from './order-stream.service';
import { SseParser } from './sse-parser';

describe('SseParser', () => {
  it('puts an event together again, wherever the chunks were cut', () => {
    const text = ':heartbeat\n\nevent:order-placed\ndata:{"orderId":7}\n\nevent: x\r\ndata: a\r\ndata: b\r\n\r\ndata:alone\n\n';
    const expected = [
      { name: 'order-placed', data: '{"orderId":7}' }, { name: 'x', data: 'a\nb' }, { name: 'message', data: 'alone' }
    ];
    for (let size = 1; size <= text.length; size++) {
      const parser = new SseParser();
      const events = [];
      for (let i = 0; i < text.length; i += size) events.push(...parser.push(text.slice(i, i + size)));
      expect(events).toEqual(expected);
    }
  });
});

describe('OrderStreamService', () => {
  let connections: { token: string | null; send: (text: string) => void; cut: () => void }[];
  let answers: number[];
  let expired: boolean;
  let token: string;
  let refreshes: number;
  let service: OrderStreamService;

  beforeEach(() => {
    vi.useFakeTimers();
    connections = [];
    answers = [];
    expired = false;
    token = 'first';
    refreshes = 0;
    const auth = {
      isLoggedIn: signal(true),
      getToken: () => token,
      isTokenExpired: () => expired,
      refresh: () => {
        refreshes++;
        expired = false;
        token = `renewed-${refreshes}`;
        return of({ token, refreshToken: 'r' });
      }
    };
    vi.stubGlobal('fetch', vi.fn(async (_path: string, init: RequestInit) => {
      const status = answers.shift() ?? 200;
      if (status !== 200) return new Response('', { status });
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start: c => { controller = c; } });
      init.signal!.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
      connections.push({
        token: (init.headers as Record<string, string>)['Authorization'],
        send: text => controller.enqueue(new TextEncoder().encode(text)),
        cut: () => controller.close()
      });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    }));
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    service = TestBed.inject(OrderStreamService);
  });

  afterEach(() => {
    service.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('is live once connected, and passes the events on', async () => {
    const events: OrderStreamEvent[] = [];
    service.events.subscribe(e => events.push(e));
    service.start(ADMIN_STREAM);
    expect(service.state()).toBe('connecting');
    await pass(0);
    expect(service.state()).toBe('live');
    connections[0].send('event:order-placed\ndata:{"orderId":7,"status":"PENDING"}\n\nevent:order-placed\ndata:not json\n\n');
    await pass(0);
    expect(events).toEqual([{ name: 'order-placed', orderId: 7, status: 'PENDING' }]);
  });

  it('says since when it is offline, waits longer each time, and tells when it is back', async () => {
    let recovered = 0;
    service.recovered.subscribe(() => recovered++);
    service.start(ADMIN_STREAM);
    await pass(10_000);
    answers = [503, 503, 503, 503, 503];
    const cutAt = Date.now();
    connections[0].cut();
    await pass(0);
    expect(service.state()).toBe('reconnecting');
    expect(service.lostAt()?.getTime()).toBe(cutAt);

    // attempts after 1, 2, 4, 8 s, each up to 20 % later
    await pass(500);
    expect(fetch).toHaveBeenCalledTimes(1);
    await pass(18_000);
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(service.state()).toBe('offline');
    expect(service.lostAt()?.getTime()).toBe(cutAt);
    expect(recovered).toBe(0);

    await pass(60_000);
    expect(service.state()).toBe('live');
    expect(service.lostAt()).toBeNull();
    expect(recovered).toBe(1);
  });

  it('reconnects with a fresh token when the old one has expired', async () => {
    service.start(ADMIN_STREAM);
    await pass(10_000);
    expired = true;
    connections[0].cut();
    await pass(1500);
    expect(connections.map(c => c.token)).toEqual(['Bearer first', 'Bearer renewed-1']);
  });

  it('refreshes after a 401, even for a token that looks valid here', async () => {
    answers = [401];
    service.start(ADMIN_STREAM);
    await pass(1500);
    expect(connections.map(c => c.token)).toEqual(['Bearer renewed-1']);
  });

  it('gives up on a connection that has gone silent', async () => {
    service.start(ADMIN_STREAM);
    await pass(50_000);
    connections[0].send(':heartbeat\n\n');
    await pass(50_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await pass(12_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(service.state()).toBe('live');
  });

  const look = (state: 'visible' | 'hidden') => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('a tab that stays hidden gives its connection back, and catches up when it is looked at again', async () => {
    let recovered = 0;
    service.recovered.subscribe(() => recovered++);
    service.start(ADMIN_STREAM);
    await pass(0);
    const signal = vi.mocked(fetch).mock.calls[0][1]!.signal!;
    // a short look at another tab changes nothing
    look('hidden');
    await pass(50_000);
    look('visible');
    connections[0].send(':heartbeat\n\n');
    await pass(20_000);
    expect(signal.aborted).toBe(false);

    look('hidden');
    connections[0].send(':heartbeat\n\n');
    await pass(60_000);
    expect(signal.aborted).toBe(true);
    await pass(600_000);
    window.dispatchEvent(new Event('online'));
    await pass(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(recovered).toBe(0);

    look('visible');
    await pass(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(service.state()).toBe('live');
    expect(recovered).toBe(1);
  });

  it('does not reconnect once stopped', async () => {
    service.start(ADMIN_STREAM);
    await pass(0);
    service.stop();
    await pass(120_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(service.lostAt()).toBeNull();
  });

  it('keeps trying when the token cannot be refreshed', async () => {
    expired = true;
    vi.spyOn(TestBed.inject(AuthService), 'refresh').mockReturnValue(throwError(() => new Error('down')));
    service.start(ADMIN_STREAM);
    await pass(5000);
    expect(fetch).not.toHaveBeenCalled();
    expect(service.state()).toBe('reconnecting');
  });
});
