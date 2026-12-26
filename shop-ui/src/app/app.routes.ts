import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { AuthService } from './core/services/auth.service';

export const routes: Routes = [
  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login.component')
        .then(m => m.LoginComponent)
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./features/auth/register/register.component')
        .then(m => m.RegisterComponent)
  },
  // two pages behind one address: a customer never downloads the admins'
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./features/admin/admin-dashboard.component')
        .then(m => m.AdminDashboardComponent),
    canMatch: [() => inject(AuthService).isAdmin()],
    canActivate: [authGuard]
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./features/dashboard/dashboard.component')
        .then(m => m.DashboardComponent),
    canActivate: [authGuard]
  },
  {
    path: 'products',
    loadComponent: () =>
      import('./features/products/products.component')
        .then(m => m.ProductsComponent),
    canActivate: [authGuard]
  },
  {
    path: 'audit/orders/:orderId',
    loadComponent: () =>
      import('./features/audit/audit-timeline.component')
        .then(m => m.AuditTimelineComponent),
    canActivate: [authGuard]
  },
  {
    path: 'audit',
    loadComponent: () =>
      import('./features/audit/audit.component')
        .then(m => m.AuditComponent),
    canActivate: [authGuard]
  },
  { path: '**', redirectTo: '/dashboard' }
];
