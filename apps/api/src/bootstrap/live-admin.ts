import { UserRole, UserStatus } from '@cityrider/database';
import * as bcrypt from 'bcryptjs';

import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';

export async function ensureLiveAdministrator(
  prisma: PrismaService,
  configService: ConfigService,
) {
  const email = configService.get<string>('LIVE_ADMIN_EMAIL')?.trim();
  const password = configService.get<string>('LIVE_ADMIN_PASSWORD');
  if (!email || !password) return false;

  // This runs before the API starts listening. Avoid a bcrypt hash on every
  // cold start when the bootstrap account already exists.
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return true;

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      firstName: configService.get<string>('LIVE_ADMIN_FIRST_NAME')?.trim() || 'Live',
      lastName: configService.get<string>('LIVE_ADMIN_LAST_NAME')?.trim() || 'Administrator',
      email,
      password: passwordHash,
      role: UserRole.ADMINISTRATOR,
      status: UserStatus.ACTIVE,
    },
  });
  return true;
}
