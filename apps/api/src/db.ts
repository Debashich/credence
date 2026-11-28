import { PrismaClient } from '@prisma/client';

let url = process.env.DATABASE_URL;

if (process.env.NODE_ENV === 'test') {
  if (process.env.TEST_DATABASE_URL) {
    url = process.env.TEST_DATABASE_URL;
  } else if (process.env.DATABASE_URL) {
    try {
      const parsed = new URL(process.env.DATABASE_URL);
      if (
        ['localhost', '127.0.0.1'].includes(parsed.hostname) &&
        parsed.pathname.replace(/^\//, '').startsWith('credence')
      ) {
        parsed.pathname = '/credence_test';
        url = parsed.toString();
      }
    } catch {
      // fallback to default DATABASE_URL
    }
  }
}

export const db = new PrismaClient(
  url ? { datasources: { db: { url } } } : undefined,
);
