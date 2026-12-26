import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { authInterceptor } from './auth.interceptor';

const jwt = (n: number) => `h.${btoa(JSON.stringify({ sub: 'a@example.com', exp: 4102444800, n }))}.s`;
const settle = () => new Promise(resolve => setTimeout(resolve));

// The dashboard sends several requests at once: when the token expires, they all get a 401 together
describe('authInterceptor', () => {
  let http: HttpClient;
  let server: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('token', jwt(1));
    localStorage.setItem('refreshToken', 'refresh-1');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
  });

  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  it('refreshes once for all of them, and sends each again with the new token', async () => {
    const answers: unknown[] = [];
    for (const path of ['/a', '/b', '/c']) http.get(path).subscribe(body => answers.push(body));
    server.expectOne('/a').flush(null, unauthorized);
    server.expectOne('/b').flush(null, unauthorized);
    await settle();
    const refresh = server.expectOne('/auth/refresh');
    expect(refresh.request.body).toEqual({ refreshToken: 'refresh-1' });
    refresh.flush({ token: jwt(2), refreshToken: 'refresh-2' });
    await settle();
    // the third 401 comes after the refresh: the new token is there already
    server.expectOne('/c').flush(null, unauthorized);
    await settle();
    for (const path of ['/a', '/b', '/c']) {
      const again = server.expectOne(path);
      expect(again.request.headers.get('Authorization')).toBe(`Bearer ${jwt(2)}`);
      again.flush(path);
    }
    expect(answers).toEqual(['/a', '/b', '/c']);
    expect(localStorage.getItem('refreshToken')).toBe('refresh-2');
    server.verify();
  });

  it('signs out when the refresh token is refused', async () => {
    http.get('/a').subscribe({ error: () => {} });
    server.expectOne('/a').flush(null, unauthorized);
    await settle();
    server.expectOne('/auth/refresh').flush(null, unauthorized);
    await settle();
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('stays signed in when the refresh could not be asked', async () => {
    let failed = false;
    http.get('/a').subscribe({ error: () => failed = true });
    server.expectOne('/a').flush(null, unauthorized);
    await settle();
    server.expectOne('/auth/refresh').flush(null, { status: 503, statusText: 'Unavailable' });
    await settle();
    expect(failed).toBe(true);
    expect(localStorage.getItem('token')).toBe(jwt(1));
  });
});
