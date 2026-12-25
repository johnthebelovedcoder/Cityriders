import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { PrismaService } from '../../../prisma/prisma.service';

import type { JwtPayload } from '@cityrider/types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload & { purpose?: string; mfaVerified?: boolean }) {
    if (payload.purpose || !payload.sid) return null;
    // Read current account state and role on every request so deactivation or
    // a role change takes effect immediately instead of waiting for token expiry.
    const [[user], session] = await Promise.all([
      this.prisma.$queryRaw<Array<{ id: string; email: string; role: string; status: string; customerId: string | null; mfaEnabled: boolean }>>`
        SELECT "id", "email", "role"::text AS "role", "status"::text AS "status", "customerId", "mfaEnabled" FROM "users" WHERE "id" = ${payload.sub} LIMIT 1
      `,
      this.prisma.authSession.findFirst({
        where: { id: payload.sid, userId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true },
      }),
    ]);
    if (!session) return null;
    if (!user || user.status !== 'ACTIVE') return null;
    if (
      this.mfaEnabled() &&
      (user.role === 'ADMINISTRATOR' || user.role === 'DISPATCHER') &&
      (!user.mfaEnabled || payload.mfaVerified !== true)
    ) {
      return null;
    }
    return { id: user.id, email: user.email, role: user.role, customerId: user.customerId, sessionId: session.id };
  }

  private mfaEnabled() {
    return this.configService.get<string>('MFA_ENABLED', 'false') === 'true';
  }
}
