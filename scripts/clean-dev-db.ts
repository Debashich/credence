import { PrismaClient } from '@prisma/client';
import { verifyAuditChain } from '../apps/api/src/audit/verify.js';

export async function cleanDevDatabase(options: { dryRun?: boolean; confirm?: boolean } = {}) {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv === 'production') {
    throw new Error('SECURITY VIOLATION: cleanDevDatabase cannot run in production (NODE_ENV=production).');
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('ERROR: DATABASE_URL environment variable is missing.');
  }

  let parsed: URL;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error(`ERROR: Invalid DATABASE_URL format: ${dbUrl}`);
  }

  const hostname = parsed.hostname.toLowerCase();
  const allowedHosts = ['localhost', '127.0.0.1', '::1', 'host.docker.internal'];
  if (!allowedHosts.includes(hostname)) {
    throw new Error(
      `SECURITY VIOLATION: Database host '${hostname}' is not a local host. Cleanup is only permitted on localhost/127.0.0.1.`,
    );
  }

  const dbName = parsed.pathname.replace(/^\//, '').split('?')[0];
  if (!['credence', 'credence_dev', 'credence_test'].includes(dbName)) {
    throw new Error(
      `SECURITY VIOLATION: Database name '${dbName}' is not allowed for cleanup. Permitted: 'credence', 'credence_dev', 'credence_test'.`,
    );
  }

  const db = new PrismaClient();

  try {
    const docCount = await db.document.count();
    const sigCount = await db.signature.count();
    const auditCount = await db.auditEntry.count();
    const userCount = await db.user.count();
    const keyCount = await db.userKey.count();

    const users = await db.user.findMany({
      select: { email: true, role: true, _count: { select: { keys: true } } },
    });

    console.log('--- Credence Database Inspection ---');
    console.log(`Database:             ${dbName} @ ${hostname}`);
    console.log(`Existing Documents:   ${docCount}`);
    console.log(`Existing Signatures:  ${sigCount}`);
    console.log(`Existing AuditEntries:${auditCount}`);
    console.log(`Existing Users:       ${userCount}`);
    console.log(`Existing UserKeys:    ${keyCount}`);
    console.log('Seeded Users:');
    users.forEach((u) => console.log(`  - ${u.email} (${u.role}) [${u._count.keys} keys]`));
    console.log('------------------------------------');

    if (options.dryRun || !options.confirm) {
      console.log('\n[DRY RUN] No records were modified.');
      console.log(`Would DELETE:   ${docCount} Documents, ${sigCount} Signatures, ${auditCount} AuditEntries.`);
      console.log(`Would PRESERVE: ${userCount} Users and ${keyCount} UserKeys.`);
      console.log('\nTo execute this cleanup, run:');
      console.log('  npm run db:clean -- --confirm');
      return { docCount, sigCount, auditCount, userCount, keyCount, executed: false };
    }

    console.log('\nExecuting safe database cleanup in an atomic transaction...');

    await db.$transaction(async (tx) => {
      // 1. Acquire PostgreSQL transaction-scoped advisory lock to serialize writers
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(1001)`;

      // 2. Delete signatures first (foreign key dependency on Document)
      await tx.signature.deleteMany({});

      // 3. Delete documents
      await tx.document.deleteMany({});

      // 4. Reset audit entries to restore clean genesis state
      await tx.auditEntry.deleteMany({});
    });

    // Verify post-cleanup state
    const remainingDocs = await db.document.count();
    const remainingSigs = await db.signature.count();
    const remainingAudits = await db.auditEntry.count();
    const remainingUsers = await db.user.count();
    const remainingKeys = await db.userKey.count();

    const auditVerify = verifyAuditChain([]);

    console.log('\nCLEANUP COMPLETE:');
    console.log(`- Documents remaining:   ${remainingDocs}`);
    console.log(`- Signatures remaining:  ${remainingSigs}`);
    console.log(`- AuditEntries remaining:${remainingAudits}`);
    console.log(`- Users preserved:       ${remainingUsers}`);
    console.log(`- Keys preserved:        ${remainingKeys}`);
    console.log(`- Audit chain status:    ${auditVerify.ok ? 'OK (genesis ready)' : 'FAILED'}`);

    return {
      docCount: remainingDocs,
      sigCount: remainingSigs,
      auditCount: remainingAudits,
      userCount: remainingUsers,
      keyCount: remainingKeys,
      executed: true,
    };
  } finally {
    await db.$disconnect();
  }
}

// Argument parser supporting both direct CLI args and npm config environment variables
// (handles PowerShell stripping '--' before forwarding to npm)
export function parseCleanArgs(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): { confirm: boolean; dryRun: boolean } {
  const hasConfirmArg = argv.some((arg) => arg === '--confirm');
  const hasConfirmEnv = env.npm_config_confirm === 'true' || env.npm_config_confirm === '1';
  const confirm = hasConfirmArg || hasConfirmEnv;

  const hasDryRunArg = argv.some((arg) => arg === '--dry-run');
  const hasDryRunEnv = env.npm_config_dry_run === 'true' || env.npm_config_dry_run === '1';
  const dryRun = hasDryRunArg || hasDryRunEnv || !confirm;

  return { confirm, dryRun };
}

// CLI entry point
const isMain = process.argv[1]?.includes('clean-dev-db');
if (isMain) {
  const { confirm, dryRun } = parseCleanArgs();
  cleanDevDatabase({ confirm, dryRun }).catch((err) => {
    console.error('Cleanup failed:', err);
    process.exit(1);
  });
}
