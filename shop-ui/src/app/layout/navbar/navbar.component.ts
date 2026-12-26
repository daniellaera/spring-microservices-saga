import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ConfirmationService, MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { PopoverModule } from 'primeng/popover';
import { AuthService } from '../../core/services/auth.service';
import { CartService } from '../../core/services/cart.service';
import { AppNotification, NotificationService } from '../../core/services/notification.service';
import { ThemeService } from '../../core/services/theme.service';
import { time } from '../../shared/format';
import { DateTimePipe } from '../../shared/format.pipes';
import { environment } from '../../../environments/environment';
import { ProfileDialogComponent } from '../profile/profile-dialog.component';

const ADMIN_PAGES = [
  { label: 'Dashboard', path: '/dashboard' },
  { label: 'Products', path: '/products' },
  { label: 'Audit trail', path: '/audit' }
];

/** One row at every width: on a phone the admin pages move into the account menu. */
@Component({
  selector: 'app-navbar',
  imports: [
    RouterLink, RouterLinkActive, ButtonModule, MenuModule, PopoverModule, DateTimePipe, ProfileDialogComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.scss'
})
export class NavbarComponent {
  private auth = inject(AuthService);
  private notificationService = inject(NotificationService);
  private cart = inject(CartService);
  private confirmation = inject(ConfirmationService);
  protected theme = inject(ThemeService);

  protected isLoggedIn = this.auth.isLoggedIn;
  protected isAdmin = this.auth.isAdmin;
  protected userInitial = this.auth.userInitial;
  protected notifications = this.notificationService.notifications;
  protected unreadCount = this.notificationService.unreadCount;
  protected sessionTime = this.auth.sessionTimeRemaining;
  protected sessionTimeLow = this.auth.sessionTimeLow;
  protected cartCount = this.cart.itemCount;

  protected pages = computed(() => this.isLoggedIn() && this.isAdmin() ? ADMIN_PAGES : []);
  readonly paletteOpened = output<void>();
  protected readonly shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  protected showProfile = signal(false);

  protected version = environment.version;
  protected buildNumber = environment.buildNumber;

  protected menuItems = computed<MenuItem[]>(() => [
    { label: this.auth.currentEmail() ?? 'Account', disabled: true },
    { separator: true },
    ...this.pages().map(page => ({ label: page.label, routerLink: page.path, styleClass: 'phone-only' })),
    { label: 'Profile', icon: 'pi pi-user-edit', command: () => this.showProfile.set(true) },
    { label: 'Sign out', icon: 'pi pi-sign-out', command: () => this.confirmLogout() }
  ]);

  protected cartLabel = computed(() => {
    const count = this.cartCount();
    return count ? `Shopping cart, ${count} product${count === 1 ? '' : 's'}` : 'Shopping cart';
  });

  protected sessionTitle(): string {
    return `Session expires at ${time(this.auth.getTokenExpirationTime())}`;
  }

  protected toggleCart(): void {
    this.cart.toggleCart();
  }

  protected iconOf(notification: AppNotification): string {
    return { success: 'pi pi-check-circle', error: 'pi pi-times-circle', info: 'pi pi-info-circle' }[notification.type];
  }

  protected readNotifications(): void {
    this.notificationService.markAllAsRead();
  }

  protected removeNotification(id: number): void {
    this.notificationService.remove(id);
  }

  protected clearNotifications(): void {
    this.notificationService.clear();
  }

  private confirmLogout(): void {
    this.confirmation.confirm({
      message: 'Are you sure you want to sign out?',
      header: 'Sign out',
      acceptLabel: 'Sign out',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonStyleClass: 'p-button-text p-button-secondary',
      accept: () => this.auth.logout()
    });
  }
}
