import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

// a 401 from these is their answer, not an expired token
const WITHOUT_RETRY = ['/auth/login', '/auth/verify-otp', '/auth/refresh', '/auth/logout'];

const withToken = (req: HttpRequest<unknown>, token: string | null) =>
  token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

/** Adds the token. After a 401 it refreshes once, together with every other request that got one, and tries again. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const usedToken = auth.getToken();

  return next(withToken(req, usedToken)).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status !== 401 || WITHOUT_RETRY.some(path => req.url.includes(path))) {
        return throwError(() => error);
      }
      // refreshed while this request was on its way
      const current = auth.getToken();
      if (current && current !== usedToken) {
        return next(withToken(req, current));
      }
      return auth.refresh().pipe(
        catchError(refreshError => {
          auth.refreshFailed(refreshError);
          return throwError(() => refreshError);
        }),
        switchMap(({ token }) => next(withToken(req, token)))
      );
    })
  );
};
