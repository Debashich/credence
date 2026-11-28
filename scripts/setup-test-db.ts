import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL is required to locate the PostgreSQL server.');
  }

  const parsed = new URL(dbUrl);
  const testDbName = 'credence_test';

  parsed.pathname = `/${testDbName}`;
  const testDbUrl = parsed.toString();

  console.log(`Target Test Database URL: ${testDbUrl.replace(/:[^:@]+@/, ':***@')}`);

  // Connect to default DB to check / create test DB
  const defaultClient = new PrismaClient();
  try {
    const existing = await defaultClient.$queryRawUnsafe<Array<{ datname: string }>>(
      `SELECT datname FROM pg_database WHERE datname = '${testDbName}';`,
    );

    if (existing.length === 0) {
      console.log(`Database '${testDbName}' does not exist. Creating...`);
      await defaultClient.$executeRawUnsafe(`CREATE DATABASE "${testDbName}";`);
      console.log(`Database '${testDbName}' created successfully.`);
    } else {
      console.log(`Database '${testDbName}' already exists.`);
    }
  } finally {
    await defaultClient.$disconnect();
  }

  // Run Prisma migrations and seed against test DB
  console.log('Applying migrations to test database...');
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: testDbUrl },
  });

  console.log('Seeding demo users on test database...');
  execSync('npx tsx prisma/seed.ts', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: testDbUrl },
  });

  console.log('\nTest database setup complete!');
  console.log(`Set TEST_DATABASE_URL="${testDbUrl}" to run tests against this isolated database.`);
}

main().catch((err) => {
  console.error('Test DB setup failed:', err);
  process.exit(1);
});
