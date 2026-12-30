import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { passwordFingerprint, signUserInvite } from '../auth/user-invite-token';
import { brandedEmail, escapeHtml } from '../notifications/email-layout';
import { NotificationsService } from '../notifications/notifications.service';

const INVITE_HOURS = 48;

const ROLE_LABEL: Record<string, string> = {
  ADMINISTRATOR: 'Administrator',
  MANAGER: 'Manager',
  ACCOUNTANT: 'Accountant',
  DISPATCHER: 'Dispatcher',
  RIDER: 'Rider',
  CEO_EXECUTIVE: 'Executive',
  CUSTOMER_SERVICE: 'Customer Service',
};

export interface InvitableUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

/** Emails a new staff member or rider a link to set their own password. */
@Injectable()
export class StaffInviteService {
  constructor(
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Riders sign in at riders.<domain>, everyone else at admin.<domain>. */
  private portalBase(role: string): string {
    const explicit = this.config.get<string>(role === 'RIDER' ? 'RIDER_APP_URL' : 'STAFF_APP_URL');
    if (explicit) return explicit;
    const appUrl = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    try {
      const url = new URL(appUrl);
      if (url.hostname === 'localhost' || /^[\d.]+$/.test(url.hostname)) return appUrl;
      url.hostname = `${role === 'RIDER' ? 'riders' : 'admin'}.${url.hostname.replace(/^www\./, '')}`;
      return url.origin;
    } catch {
      return appUrl;
    }
  }

  createInviteUrl(user: InvitableUser, passwordHash: string): string {
    const token = signUserInvite(
      {
        userId: user.id,
        email: user.email,
        name: `${user.firstName} ${user.lastName}`.trim(),
        fp: passwordFingerprint(passwordHash),
        exp: Date.now() + INVITE_HOURS * 3600 * 1000,
      },
      this.config.getOrThrow<string>('JWT_SECRET'),
    );
    return `${this.portalBase(user.role)}/accept-invite?token=${encodeURIComponent(token)}`;
  }

  /** `passwordHash` is the user's placeholder password; the link stops working once they replace it. */
  async send(user: InvitableUser, passwordHash: string): Promise<{ inviteUrl: string; emailed: boolean }> {
    const inviteUrl = this.createInviteUrl(user, passwordHash);
    if (!this.notifications.isEmailConfigured) return { inviteUrl, emailed: false };

    const role = ROLE_LABEL[user.role] ?? 'team member';
    try {
      const sent = await this.notifications.sendEmail(
        user.email,
        'You have been added to CityRiders',
        brandedEmail({
          heading: 'Welcome to CityRiders',
          bodyHtml: `<p style="margin:0 0 12px">Hi <strong>${escapeHtml(user.firstName)}</strong>,</p>
            <p style="margin:0">An account has been created for you on CityRiders with the role <strong>${escapeHtml(role)}</strong>. Choose a password to activate it and sign in.</p>`,
          button: { label: 'Set your password', url: inviteUrl },
          note: `This link expires in ${INVITE_HOURS} hours. If you were not expecting this email, you can ignore it.`,
        }),
      );
      return { inviteUrl, emailed: sent };
    } catch {
      return { inviteUrl, emailed: false };
    }
  }
}
