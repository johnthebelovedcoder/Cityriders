export { PrismaClient } from './generated/prisma';
export type { Prisma } from './generated/prisma';
export {
  PackageStatus, UserRole, UserStatus, RiderStatus, ExpenseCategory, PaymentMethod, PaymentStatus,
  BillingCycle, PaymentTerms, CustomerStatus, InvoiceStatus,
} from './generated/prisma';

import { PrismaClient } from './generated/prisma';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'error', 'warn']
        : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
