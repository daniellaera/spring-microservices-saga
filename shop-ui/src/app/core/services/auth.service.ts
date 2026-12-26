import { Injectable, signal, computed } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, finalize, firstValueFrom, from, shareReplay, tap } from 'rxjs';

interface AuthResponse {
  token: string;
  refreshToken: string;
}

export interface OtpInitiatedResponse {
  requiresOtp: boolean;
  email: string;
  message: string;
}

// NOTE: Storing JWT in localStorage is acceptable for
// this portfolio project. Production banking apps should
// use httpOnly cookies for XSS protection.
// Refresh tokens should always use httpOnly cookies.
@Injectable({ providedIn: 'root' })
export class AuthService {
  private static readonly SESSION_WARNING_THRESHOLD_S = 300;
  private static readonly REFRESH_RETRY_MS = 5000;

  private refreshing: Observable<AuthResponse> | null = null;
  private retryRefresh: ReturnType<typeof setTimeout> | null = null;

  private loggedIn = signal(!!localStorage.getItem('token'));
  private emailSignal = signal<string | null>(
    localStorage.getItem('userEmail')
  );
  private roleSignal = signal<string>(
    localStorage.getItem('userRole') ?? 'USER'
  );

  isLoggedIn = this.loggedIn.asReadonly();
  currentEmail = this.emailSignal.asReadonly();
  displayName = signal<string>('');
  userInitial = computed(() => {
    const name = this.displayName();
    if (name) return name.charAt(0).toUpperCase();
    return this.emailSignal()?.charAt(0)?.toUpperCase() ?? 'U';
  });
  isAdmin = computed(() => this.roleSignal() === 'ADMIN');

  sessionTimeRemaining = signal('');
  sessionTimeLow = signal(false);
  private sessionInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    private router: Router,
    private http: HttpClient
  ) {
    if (this.loggedIn()) {
      this.displayName.set(this.emailSignal()?.split('@')[0] ?? '');
      // an expired access token is refreshed, as on an open page: signing out here signed out the other tabs too.
      // Later, because the interceptor of that request injects this service.
      queueMicrotask(() => this.loggedIn() && this.startSessionTimer());
    }
  }

  isTokenExpired(): boolean {
    const token = localStorage.getItem('token');
    if (!token) return true;

    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (!payload.exp) return false;
      return Date.now() >= payload.exp * 1000;
    } catch {
      return true;
    }
  }

  getTokenExpirationTime(): number | null {
    const token = localStorage.getItem('token');
    if (!token) return null;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (!payload.exp) return null;
      return payload.exp * 1000;
    } catch {
      return null;
    }
  }

  getRemainingTime(): number {
    const exp = this.getTokenExpirationTime();
    if (!exp) return 0;
    return Math.max(0, exp - Date.now());
  }

  startSessionTimer(): void {
    this.stopSessionTimer();
    this.updateSessionTime();
    this.sessionInterval = setInterval(() => {
      this.updateSessionTime();
    }, 1000);
  }

  stopSessionTimer(): void {
    if (this.sessionInterval) {
      clearInterval(this.sessionInterval);
      this.sessionInterval = null;
    }
  }

  private updateSessionTime(): void {
    const remaining = this.getRemainingTime();
    if (remaining <= 0) {
      this.sessionTimeRemaining.set('Refreshing...');
      this.sessionTimeLow.set(true);
      this.stopSessionTimer();
      this.tryRefreshOnExpiry();
      return;
    }

    const totalSeconds = Math.floor(remaining / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    this.sessionTimeLow.set(totalSeconds < AuthService.SESSION_WARNING_THRESHOLD_S);

    if (hours > 0) {
      this.sessionTimeRemaining.set(
        `${hours}h ${minutes.toString().padStart(2, '0')}m ${seconds.toString().padStart(2, '0')}s`
      );
    } else {
      this.sessionTimeRemaining.set(
        `${minutes.toString().padStart(2, '0')}m ${seconds.toString().padStart(2, '0')}s`
      );
    }
  }

  private tryRefreshOnExpiry(): void {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) {
      this.logout();
      return;
    }

    this.refresh().subscribe({ error: error => this.refreshFailed(error) });
  }

  /** The session is over when the refresh token is refused, not when the server could not be asked: try again later. */
  refreshFailed(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : 401;
    if (status !== 0 && status !== 429 && status < 500) {
      this.logout();
    } else if (!this.retryRefresh) {
      this.retryRefresh = setTimeout(() => {
        this.retryRefresh = null;
        if (this.loggedIn() && this.isTokenExpired()) this.tryRefreshOnExpiry();
      }, AuthService.REFRESH_RETRY_MS);
    }
  }

  login(token: string, refreshToken: string, email: string, role: string): void {
    localStorage.setItem('token', token);
    localStorage.setItem('refreshToken', refreshToken);
    localStorage.setItem('userEmail', email);
    localStorage.setItem('userRole', role);
    this.loggedIn.set(true);
    this.emailSignal.set(email);
    this.roleSignal.set(role);
    this.displayName.set(email.split('@')[0] ?? '');
    this.startSessionTimer();
  }

  initiateLogin(email: string, password: string): Observable<OtpInitiatedResponse> {
    return this.http.post<OtpInitiatedResponse>('/auth/login', { email, password });
  }

  verifyOtp(email: string, otp: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>('/auth/verify-otp', { email, otp }).pipe(
      tap((response) => {
        const payload = JSON.parse(atob(response.token.split('.')[1]));
        const role = payload.role ?? payload.authorities?.[0] ?? 'USER';
        this.login(response.token, response.refreshToken, email, role);
      })
    );
  }

  /**
   * New tokens for the refresh token. auth-service revokes the old refresh token, so a second refresh at the same time
   * fails, and logged the user out: every caller of this tab shares one request, and the tabs wait for each other.
   */
  refresh(): Observable<AuthResponse> {
    this.refreshing ??= from(this.refreshAlone(localStorage.getItem('token'))).pipe(
      finalize(() => this.refreshing = null),
      shareReplay(1)
    );
    return this.refreshing;
  }

  private async refreshAlone(oldToken: string | null): Promise<AuthResponse> {
    const renew = async (): Promise<AuthResponse> => {
      const token = localStorage.getItem('token');
      const refreshToken = localStorage.getItem('refreshToken');
      if (token && refreshToken && token !== oldToken && !this.isTokenExpired()) {
        // another tab was first: its tokens are ours too
        this.startSessionTimer();
        return { token, refreshToken };
      }
      const response = await firstValueFrom(this.http.post<AuthResponse>('/auth/refresh', { refreshToken }));
      localStorage.setItem('token', response.token);
      localStorage.setItem('refreshToken', response.refreshToken);
      this.startSessionTimer();
      return response;
    };
    // Web Locks need https or localhost; without them, this tab is still careful
    return navigator.locks ? navigator.locks.request('shop-token-refresh', renew) : renew();
  }

  logout(): void {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      this.http.post('/auth/logout', { refreshToken }).subscribe({ error: () => {} });
    }
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('userRole');
    this.loggedIn.set(false);
    this.emailSignal.set(null);
    this.roleSignal.set('USER');
    this.displayName.set('');
    this.stopSessionTimer();
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return localStorage.getItem('token');
  }
}
