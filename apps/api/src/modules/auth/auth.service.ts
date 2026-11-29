import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';

import type { JwtPayload } from '@cityrider/types';

import { UsersService } from '../users/users.service';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user || user.status !== 'ACTIVE') return null;

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return null;

    const { password: _pw, ...rest } = user;
    return rest;
  }

  async login(user: { id: string; email: string; role: string }) {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role as any };
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, {
      expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
    });
    this.audit.log({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id }).catch(() => void 0);
    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string) {
    try {
      const payload = this.jwtService.verify<JwtPayload>(refreshToken, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
      const user = await this.usersService.findById(payload.sub);
      if (!user || user.status !== 'ACTIVE') throw new UnauthorizedException();
      return this.login(user);
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  async forgotPassword(email: string) {
    const user = await this.usersService.findByEmail(email);
    // Always return success to avoid leaking whether the email exists
    if (!user) return { message: 'If that email exists, a reset link has been sent.' };

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.prisma.passwordResetToken.create({ data: { email, token, expiresAt } });

    // In production this would send an email; for now log it so dev can test
    console.log(`[Auth] Password reset token for ${email}: ${token}`);

    return { message: 'If that email exists, a reset link has been sent.' };
  }

  async resetPassword(token: string, newPassword: string) {
    const record = await this.prisma.passwordResetToken.findFirst({
      where: { token, usedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!record) throw new BadRequestException('Invalid or expired reset token');

    const user = await this.usersService.findByEmail(record.email);
    if (!user) throw new BadRequestException('User not found');

    const hashed = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({ where: { id: user.id }, data: { password: hashed } });
    await this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });

    return { message: 'Password updated successfully' };
  }

  async acceptPortalInvite(token: string, password: string) {
    let payload: { customerId?: string; email?: string; name?: string; exp?: number };
    try {
      payload = JSON.parse(Buffer.from(decodeURIComponent(token), 'base64').toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid invite link');
    }
    if (!payload.email || !payload.customerId) throw new BadRequestException('Invalid invite link');
    if (payload.exp && payload.exp < Date.now()) throw new BadRequestException('This invite link has expired');
    if (!password?.trim()) throw new BadRequestException('A password is required');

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
      // Portal user already exists — just update the password
      const hashed = await bcrypt.hash(password, 12);
      await this.prisma.user.update({ where: { id: user.id }, data: { password: hashed, status: 'ACTIVE' as any } });
    }

    const tokens = await this.login({ id: user.id, email: user.email, role: user.role });
    return { ...tokens, firstName: user.firstName, lastName: user.lastName };
  }
}
