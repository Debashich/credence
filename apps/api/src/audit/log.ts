import type { Prisma } from '@prisma/client';
import { entryHash, GENESIS } from './verify.js';

// Call inside a transaction. The lock serialises writers until commit.
export async function appendAudit(
  tx: Prisma.TransactionClient,
  actorId: string,
  action: string,
  docId: string,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(1001)`;
  const last = await tx.auditEntry.findFirst({ orderBy: { seq: 'desc' } });
  const entry = {
    seq: (last?.seq ?? 0) + 1,
    at: new Date().toISOString(),
    actorId,
    action,
    docId,
    prevHash: last?.hash ?? GENESIS,
  };
  await tx.auditEntry.create({ data: { ...entry, hash: entryHash(entry) } });
}
