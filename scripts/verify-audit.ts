import { db } from '../apps/api/src/db.js';
import { verifyAuditChain } from '../apps/api/src/audit/verify.js';

const entries = await db.auditEntry.findMany({ orderBy: { seq: 'asc' } });
const result = verifyAuditChain(entries);
console.log(
  result.ok
    ? `Audit chain OK: ${entries.length} entries, head ${result.head}`
    : `Audit chain BROKEN at position ${result.at}: ${result.reason}`,
);
await db.$disconnect();
process.exitCode = result.ok ? 0 : 1;
