import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { AuthService } from './auth.service';

const jwt = (exp: number) => `h.${btoa(JSON.stringify({ sub: 'a@example.com', exp }))}.s`;
const VALID = jwt(4102444800);
const settle = () => new Promise(resolve => setTimeout(resolve));

// a laptop that wakes up, or a visit after more than the access token's 15 minutes
describe('AuthService, opened with an expired access token', () => {
  let server: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  const open = (tokens: Record<string, string>) => {
    localStorage.clear();
    Object.entries({ userEmail: 'a@example.com', userRole: 'ADMIN', ...tokens }).forEach(([key, value]) => localStorage.setItem(key, value));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    server = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthService);
  };

  afterEach(() => {
    TestBed.inject(AuthService).stopSessionTimer();
    server.verify();
  });

  it('refreshes it, and the session goes on', async () => {
    const auth = open({ token: jwt(1), refreshToken: 'refresh-1' });
    await settle();
    server.expectOne('/auth/refresh').flush({ token: VALID, refreshToken: 'refresh-2' });
    await settle();
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.isAdmin()).toBe(true);
    expect(auth.getToken()).toBe(VALID);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('signs out when the refresh token is refused, or missing', async () => {
    const auth = open({ token: jwt(1), refreshToken: 'refresh-1' });
    await settle();
    server.expectOne('/auth/refresh').flush(null, { status: 400, statusText: 'Bad Request' });
    await settle();
    expect(auth.isLoggedIn()).toBe(false);
    server.expectOne('/auth/logout').flush(null);
    server.verify();

    TestBed.resetTestingModule();
    const without = open({ token: jwt(1) });
    await settle();
    expect(without.isLoggedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
