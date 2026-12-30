import * as crypto from 'crypto';

import { UserRole, type JwtPayload } from '@cityrider/types';
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';


import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { brandedEmail } from '../notifications/email-layout';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';

import { verifyCustomerInvite } from './customer-invite-token';
import { passwordFingerprint, verifyUserInvite } from './user-invite-token';
import { TwoFactorService } from './two-factor.service';

type MfaChallengePurpose = 'mfa_setup' | 'mfa_verify';

interface MfaChallengePayload extends JwtPayload {
  purpose: MfaChallengePurpose;
}

interface AuthUser {
  id: string;
  email: string;
  role: UserRole | string;
  status?: string;
  firstName?: string;
  lastName?: string;
  mfaEnabled?: boolean;
  mfaSecret?: string | null;
  mfaPendingSecret?: string | null;
  mfaPendingExpiresAt?: Date | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user || user.status !== 'ACTIVE') return null;

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return null;

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      firstName: user.firstName,
      lastName: user.lastName,
      mfaEnabled: user.mfaEnabled,
    };
  }

  async login(user: Pick<AuthUser, 'id' | 'email' | 'role' | 'status' | 'firstName' | 'lastName' | 'mfaEnabled'>) {
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Account is not active');
    }

    if (this.mfaEnabled() && this.requiresMfa(user.role)) {
      const purpose: MfaChallengePurpose = user.mfaEnabled ? 'mfa_verify' : 'mfa_setup';
      return {
        requiresMfa: true,
        setupRequired: purpose === 'mfa_setup',
        challengeToken: this.jwtService.sign(
          {
            sub: user.id,
            email: user.email,
            role: user.role,
            purpose,
          } satisfies MfaChallengePayload,
          { expiresIn: '10m' },
        ),
      };
    }

    return this.issueTokens(user);
  }

  async beginMfaSetup(challengeToken: string) {
    const payload = this.verifyMfaChallenge(challengeToken, 'mfa_setup');
    const user = await this.getMfaChallengeUser(payload);
    if (!this.requiresMfa(user.role) || user.mfaEnabled) {
      throw new UnauthorizedException('MFA setup is not available');
    }

    const setup = await this.twoFactor.createSetup(user.email);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        mfaPendingSecret: this.twoFactor.encryptSecret(setup.secret),
        mfaPendingExpiresAt: expiresAt,
      },
    });

    return {
      qrCodeDataUrl: setup.qrCodeDataUrl,
      manualEntryKey: setup.secret,
      expiresAt,
    };
  }

  async confirmMfaSetup(challengeToken: string, code: string) {
    const payload = this.verifyMfaChallenge(challengeToken, 'mfa_setup');
    const user = await this.getMfaChallengeUser(payload);
    const now = new Date();
    if (
      !this.requiresMfa(user.role) ||
      user.mfaEnabled ||
      !user.mfaPendingSecret ||
      !user.mfaPendingExpiresAt ||
      user.mfaPendingExpiresAt <= now
    ) {
      throw new UnauthorizedException('MFA setup has expired; sign in again');
    }

    const pendingSecret = user.mfaPendingSecret;
    const secret = this.twoFactor.decryptSecret(pendingSecret);
    if (!(await this.twoFactor.verifyCode(secret, code))) {
      throw new UnauthorizedException('Invalid verification code');
    }

    const recoveryCodes = this.twoFactor.generateRecoveryCodes();
    await this.prisma.$transaction(async (tx) => {
      const activated = await tx.user.updateMany({
        where: {
          id: user.id,
          mfaEnabled: false,
          mfaPendingSecret: pendingSecret,
          mfaPendingExpiresAt: { gt: now },
        },
        data: {
          mfaEnabled: true,
          mfaSecret: pendingSecret,
          mfaPendingSecret: null,
          mfaPendingExpiresAt: null,
        },
      });
      if (activated.count !== 1) {
        throw new UnauthorizedException('MFA setup has expired; sign in again');
      }

      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((recoveryCode) => ({
          userId: user.id,
          tokenHash: this.twoFactor.hashRecoveryCode(recoveryCode),
        })),
      });
    });

    return {
      ...(await this.issueTokens({ ...user, mfaEnabled: true }, true)),
      recoveryCodes,
    };
  }

  async verifyMfa(challengeToken: string, code: string) {
    const payload = this.verifyMfaChallenge(challengeToken, 'mfa_verify');
    const user = await this.getMfaChallengeUser(payload);
    if (!this.requiresMfa(user.role) || !user.mfaEnabled || !user.mfaSecret) {
      throw new UnauthorizedException('MFA verification is not available');
    }

    const normalizedCode = code.trim();
    if (/^\d{6}$/.test(normalizedCode)) {
      const secret = this.twoFactor.decryptSecret(user.mfaSecret);
      if (!(await this.twoFactor.verifyCode(secret, normalizedCode))) {
        throw new UnauthorizedException('Invalid verification code');
      }
    } else {
      const consumed = await this.prisma.mfaRecoveryCode.updateMany({
        where: {
          userId: user.id,
          tokenHash: this.twoFactor.hashRecoveryCode(normalizedCode),
          usedAt: null,
        },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException('Invalid verification code');
      }
    }

    return this.issueTokens(user, true);
  }

  private requiresMfa(role: string) {
    return role === UserRole.ADMINISTRATOR || role === UserRole.DISPATCHER;
  }

  private mfaEnabled() {
    return this.configService.get<string>('MFA_ENABLED', 'false') === 'true';
  }

  private verifyMfaChallenge(token: string, purpose: MfaChallengePurpose) {
    let payload: MfaChallengePayload;
    try {
      payload = this.jwtService.verify<MfaChallengePayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired MFA challenge');
    }
    if (payload.purpose !== purpose) {
      throw new UnauthorizedException('Invalid or expired MFA challenge');
    }
    return payload;
  }

  private async getMfaChallengeUser(payload: MfaChallengePayload) {
    const user = await this.usersService.findById(payload.sub);
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      user.role !== payload.role ||
      user.email !== payload.email
    ) {
      throw new UnauthorizedException('Invalid or expired MFA challenge');
    }
    return user;
  }

  private async issueTokens(
    user: AuthUser,
    mfaVerified = false,
  ) {
    const sessionId = crypto.randomUUID();
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role as UserRole,
      sid: sessionId,
      ...(mfaVerified ? { mfaVerified: true } : {}),
    };
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, {
      expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
    });
    const refreshPayload = this.jwtService.decode(refreshToken) as { exp?: number } | null;
    if (!refreshPayload?.exp) throw new Error('Could not determine refresh token expiry');
    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const expiresAt = new Date(refreshPayload.exp * 1000);

    await this.prisma.authSession.create({
      data: { id: sessionId, userId: user.id, refreshTokenHash, expiresAt },
    });

    this.audit.log({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id }).catch(() => void 0);
    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName ?? '',
        lastName: user.lastName ?? '',
      },
    };
  }

  async refresh(refreshToken: string) {
    let payload: JwtPayload & { purpose?: string };
    try {
      payload = this.jwtService.verify<JwtPayload & { purpose?: string }>(refreshToken, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (payload.purpose || !payload.sid) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const [user, session] = await Promise.all([
      this.usersService.findById(payload.sub),
      this.prisma.authSession.findUnique({ where: { id: payload.sid } }),
    ]);
    if (
      !user || user.status !== 'ACTIVE' ||
      !session || session.userId !== user.id || session.revokedAt ||
      session.expiresAt <= new Date() || session.refreshTokenHash !== refreshTokenHash
    ) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (
      this.mfaEnabled() &&
      this.requiresMfa(user.role) &&
      (!user.mfaEnabled || payload.mfaVerified !== true)
    ) {
      throw new UnauthorizedException('MFA verification is required');
    }
    const mfaVerified = this.mfaEnabled() && this.requiresMfa(user.role);
    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role as UserRole,
      sid: session.id,
      ...(mfaVerified ? { mfaVerified: true } : {}),
    } satisfies JwtPayload);
    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName ?? '',
        lastName: user.lastName ?? '',
      },
    };
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return;
    let payload: JwtPayload & { sid?: string };
    try {
      payload = this.jwtService.verify<JwtPayload & { sid?: string }>(refreshToken, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      return;
    }
    if (!payload.sid) return;
    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await this.prisma.authSession.updateMany({
      where: {
        id: payload.sid,
        userId: payload.sub,
        refreshTokenHash,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async forgotPassword(email: string) {
    const user = await this.usersService.findByEmail(email);
    // Always return success to avoid leaking whether the email exists
    if (!user) return { message: 'If that email exists, a reset link has been sent.' };

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: {
          OR: [
            { userId: user.id },
            { userId: null, email: user.email },
          ],
          usedAt: null,
        },
        data: { usedAt: new Date() },
      });
      await tx.passwordResetToken.create({
        data: { email, userId: user.id, token: tokenHash, expiresAt },
      });
    });

    if (this.notifications.isEmailConfigured) {
      const appUrl = this.configService.get<string>('APP_URL', 'http://localhost:3000');
      const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;
      void this.notifications.sendEmail(
        email,
        'Reset your CityRiders password',
        brandedEmail({
          heading: 'Reset your password',
          bodyHtml: '<p style="margin:0">We received a request to reset the password for your CityRiders account. Choose the button below to set a new one.</p>',
          button: { label: 'Reset password', url: resetUrl },
          note: 'This link expires in one hour. If you did not request this, you can safely ignore this email and your password will stay the same.',
        }),
      ).catch(() => void 0);
    } else if (this.configService.get<string>('NODE_ENV') === 'production') {
      console.warn('[Auth] Password reset requested but email delivery is not configured.');
    }

    return { message: 'If that email exists, a reset link has been sent.' };
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async purgePasswordResetTokens() {
    await this.prisma.passwordResetToken.deleteMany({
      where: { OR: [{ expiresAt: { lte: new Date() } }, { usedAt: { not: null } }] },
    });
  }

  async resetPassword(token: string, newPassword: string) {
    if (typeof token !== 'string' || !token.trim()) {
      throw new BadRequestException('A reset token is required');
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const record = await this.prisma.passwordResetToken.findFirst({
      where: { token: tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!record) throw new BadRequestException('Invalid or expired reset token');

    const user = record.userId
      ? await this.usersService.findById(record.userId)
      : await this.usersService.findByEmail(record.email);
    if (!user) throw new BadRequestException('User not found');

    const hashed = await bcrypt.hash(newPassword, 12);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw new BadRequestException('Invalid or expired reset token');
      await tx.user.update({ where: { id: user.id }, data: { password: hashed } });
      await tx.passwordResetToken.updateMany({
        where: {
          OR: [
            { userId: user.id },
            { userId: null, email: user.email },
          ],
          usedAt: null,
        },
        data: { usedAt: new Date() },
      });
      await tx.authSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    return { message: 'Password updated successfully' };
  }

  /** A new staff member or rider chooses their first password from an emailed link. Works once. */
  private async acceptStaffInvite(token: string, password: string) {
    const payload = verifyUserInvite(token, this.configService.getOrThrow<string>('JWT_SECRET'));
    if (!payload) throw new BadRequestException('Invalid or expired invite link');
    if (typeof password !== 'string' || password.length < 8 || !password.trim()) {
      throw new BadRequestException('Password must be at least 8 characters');
    }
    const user = await this.usersService.findByEmail(payload.email);
    if (
      !user
      || user.id !== payload.userId
      || user.status !== 'ACTIVE'
      || user.role === 'CUSTOMER'
      || passwordFingerprint(user.password) !== payload.fp
    ) {
      throw new BadRequestException('This invitation is no longer valid');
    }

    const hashed = await bcrypt.hash(password, 12);
    await this.prisma.user.update({ where: { id: user.id }, data: { password: hashed } });
    const tokens = await this.login({ id: user.id, email: user.email, role: user.role });
    return { ...tokens, firstName: user.firstName, lastName: user.lastName };
  }

  async acceptPortalInvite(token: string, password: string) {
    const payload = verifyCustomerInvite(
      token,
      this.configService.getOrThrow<string>('JWT_SECRET'),
    );
    if (!payload) return this.acceptStaffInvite(token, password);
    if (typeof password !== 'string' || password.length < 8 || !password.trim()) {
      throw new BadRequestException('Password must be at least 8 characters');
    }
    const customer = await this.prisma.customer.findUnique({
      where: { id: payload.customerId },
      select: { email: true, status: true },
    });
    if (!customer || customer.status !== 'ACTIVE' || customer.email !== payload.email) {
      throw new BadRequestException('This invitation is no longer valid');
    }

    const parts = (payload.name ?? 'Customer').split(' ');
    const firstName = parts[0] ?? 'Customer';
    const lastName = parts.slice(1).join(' ') || 'User';

    let user = await this.usersService.findByEmail(payload.email);
    if (!user) {
      // Create a new customer portal user linked to the customer account
      const hashed = await bcrypt.hash(password, 12);
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { firstName, lastName, email: payload.email!, password: hashed, role: 'CUSTOMER' as any, status: 'ACTIVE' as any },
        });
        await tx.$executeRaw`UPDATE "users" SET "customerId" = ${payload.customerId} WHERE "id" = ${created.id}`;
        return created;
      });
    } else {
      if (user.role !== 'CUSTOMER' || user.customerId !== payload.customerId) {
        throw new BadRequestException('This invitation does not match the existing account');
      }
      // Portal user already exists — just update the password
      const hashed = await bcrypt.hash(password, 12);
      const existingUserId = user.id;
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: existingUserId }, data: { password: hashed, status: 'ACTIVE' as any } });
        await tx.authSession.updateMany({
          where: { userId: existingUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });
    }

    if (!user) throw new BadRequestException('Could not activate customer account');
    const activeUser = user;
    const tokens = await this.login({ id: activeUser.id, email: activeUser.email, role: activeUser.role });
    return { ...tokens, firstName: activeUser.firstName, lastName: activeUser.lastName };
  }
}
