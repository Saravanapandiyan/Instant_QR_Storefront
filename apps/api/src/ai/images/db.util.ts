import { Prisma } from '@prisma/client';

/** Transaction-scoped PostgreSQL lock shared by all workers and API instances */
export async function advisoryLock(tx: Prisma.TransactionClient, name: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${name}))`;
}

export const TX_OPTIONS = { maxWait: 15000, timeout: 30000 };
