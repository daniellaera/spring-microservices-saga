import { ChangeDetectionStrategy, Component, effect, inject, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { take } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ProfileResponse, ProfileService } from '../../core/services/profile.service';
import { handleHttpError } from '../../core/utils/error-handler.util';

@Component({
  selector: 'app-profile-dialog',
  imports: [FormsModule, ButtonModule, DialogModule, InputTextModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    form { display: grid; gap: 0.35rem; }
    label { margin-top: 0.75rem; font-weight: 600; }
    .email { margin: 0; color: var(--shop-muted); overflow-wrap: anywhere; }
    .actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1.5rem; }
  `,
  template: `
    <p-dialog header="My profile" [(visible)]="visible" [modal]="true" [draggable]="false"
              [style]="{ width: 'min(420px, 95vw)' }">
      <form (ngSubmit)="save()">
        <p class="email">{{ email() }}</p>
        <label for="profile-first-name">First name</label>
        <input pInputText id="profile-first-name" name="firstName" autocomplete="given-name" [(ngModel)]="firstName" />
        <label for="profile-last-name">Last name</label>
        <input pInputText id="profile-last-name" name="lastName" autocomplete="family-name" [(ngModel)]="lastName" />
        <div class="actions">
          <p-button label="Cancel" type="button" [text]="true" severity="secondary" (onClick)="visible.set(false)" />
          <p-button label="Save" type="submit" [loading]="saving()" />
        </div>
      </form>
    </p-dialog>
  `
})
export class ProfileDialogComponent {
  private profiles = inject(ProfileService);
  private auth = inject(AuthService);
  private messages = inject(MessageService);

  readonly visible = model.required<boolean>();
  protected readonly email = this.auth.currentEmail;
  protected readonly saving = signal(false);
  protected readonly firstName = signal('');
  protected readonly lastName = signal('');

  constructor() {
    effect(() => {
      if (this.visible()) this.load();
    });
  }

  private load(): void {
    const show = (profile: ProfileResponse) => {
      this.firstName.set(profile.firstName || '');
      this.lastName.set(profile.lastName || '');
    };
    this.profiles.getProfile().pipe(take(1)).subscribe({
      next: show,
      error: err => {
        this.visible.set(false);
        handleHttpError(err, this.messages, 'Could not load your profile');
      }
    });
  }

  protected save(): void {
    this.saving.set(true);
    this.profiles.updateProfile({ firstName: this.firstName(), lastName: this.lastName() }).pipe(take(1)).subscribe({
      next: profile => {
        this.saving.set(false);
        this.visible.set(false);
        if (profile.displayName) this.auth.displayName.set(profile.displayName);
      },
      error: err => {
        this.saving.set(false);
        handleHttpError(err, this.messages, 'Could not update your profile');
      }
    });
  }
}
