import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import express, { type Express } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db.js';
import { auth, perAccount, perIp } from '../auth/routes.js';
import { guard, type Actor } from '../auth/guard.js';
import { Limiter } from '../auth/limiter.js';

// Load .env if present and process.env.JWT_SECRET is missing
if (!process.env.JWT_SECRET || !process.env.SEED_PASSWORD) {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const eq = trimmed.indexOf('=');
          if (eq > 0) {
            const key = trimmed.slice(0, eq).trim().replace(/^\uFEFF/, '');
            const val = trimmed.slice(eq + 1).trim();
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      }
    }
  } catch {
    // ignore
  }
}
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-auth-tests-32b';

let server: Server;
let baseUrl: string;

before(async () => {
  const app: Express = express();
  app.use(express.json());
  app.use(auth);

  // Protected test routes
  app.get('/test/protected', guard(), (_req, res) => {
    res.json({ actor: res.locals.actor });
  });

  app.get('/test/issuer-only', guard('issuer'), (_req, res) => {
    res.json({ actor: res.locals.actor });
  });

  app.get('/test/drafter-or-reviewer', guard('drafter', 'reviewer'), (_req, res) => {
    res.json({ actor: res.locals.actor });
  });

  await new Promise<void>((resolve) => {
    server = createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        baseUrl = `http://127.0.0.1:${address.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  await db.$disconnect();
});

test('login limiter: unit test blocks, then resets per guide Section 10.2', () => {
  const l = new Limiter(2, 1000);
  assert.deepEqual([l.take('a', 0), l.take('a', 1), l.take('a', 2)], [true, true, false]);
  assert.equal(l.take('a', 1001), true);
});

test('auth: 1. successful login with valid seeded credentials', async () => {
  const email = 'drafter@demo.local';
  const password = process.env.SEED_PASSWORD || 'Secret123!';

  const res = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  assert.equal(res.status, 200);
  const data = (await res.json()) as { token: string; role: string };
  assert.ok(data.token, 'Response must contain a JWT token');
  assert.equal(data.role, 'drafter');

  // Verify issued JWT claims
  const decoded = jwt.verify(data.token, process.env.JWT_SECRET!, {
    algorithms: ['HS256'],
  }) as { id: string; role: string; exp: number; iat: number };

  assert.ok(decoded.id);
  assert.equal(decoded.role, 'drafter');
  assert.ok(decoded.exp > decoded.iat);
  // 8 hours = 28800 seconds
  assert.equal(decoded.exp - decoded.iat, 8 * 3600);

  // Verify id matches database user id
  const user = await db.user.findUnique({ where: { email } });
  assert.ok(user);
  assert.equal(decoded.id, user.id);
});

test('auth: 2. login failure with incorrect password returns 401', async () => {
  const email = 'drafter@demo.local';
  const res = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'definitely-wrong-password' }),
  });

  assert.equal(res.status, 401);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'Wrong email or password');
});

test('auth: 3. login failure with nonexistent user returns 401', async () => {
  const res = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nonexistent@demo.local', password: 'somepassword' }),
  });

  assert.equal(res.status, 401);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'Wrong email or password');
});

test('auth: 4. invalid login input returns 400', async () => {
  // Missing password
  const res1 = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'drafter@demo.local' }),
  });
  assert.equal(res1.status, 400);
  const data1 = (await res1.json()) as { error: string };
  assert.equal(data1.error, 'Invalid request');

  // Invalid email format
  const res2 = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'not-an-email', password: 'password123' }),
  });
  assert.equal(res2.status, 400);

  // Extra unknown property (strict schema)
  const res3 = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'drafter@demo.local',
      password: 'password123',
      extraField: 'malicious',
    }),
  });
  assert.equal(res3.status, 400);

  // Empty password
  const res4 = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'drafter@demo.local', password: '' }),
  });
  assert.equal(res4.status, 400);
});

test('auth: 5. successful JWT verification through guard', async () => {
  const token = jwt.sign(
    { id: 'usr-123', role: 'drafter' },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '8h' },
  );

  const res = await fetch(`${baseUrl}/test/protected`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(res.status, 200);
  const body = (await res.json()) as { actor: Actor };
  assert.deepEqual(body.actor, { id: 'usr-123', role: 'drafter' });
});

test('auth: 6. rejection of missing tokens returns 401', async () => {
  // No authorization header
  const res1 = await fetch(`${baseUrl}/test/protected`);
  assert.equal(res1.status, 401);
  const data1 = (await res1.json()) as { error: string };
  assert.equal(data1.error, 'Sign in again');

  // Empty Bearer token
  const res2 = await fetch(`${baseUrl}/test/protected`, {
    headers: { Authorization: 'Bearer ' },
  });
  assert.equal(res2.status, 401);
  const data2 = (await res2.json()) as { error: string };
  assert.equal(data2.error, 'Sign in again');
});

test('auth: 7. rejection of malformed or invalid tokens returns 401', async () => {
  // Malformed garbage
  const res1 = await fetch(`${baseUrl}/test/protected`, {
    headers: { Authorization: 'Bearer not-a-valid-token' },
  });
  assert.equal(res1.status, 401);
  const data1 = (await res1.json()) as { error: string };
  assert.equal(data1.error, 'Sign in again');

  // Valid JWT structure but signed with different secret
  const forgedToken = jwt.sign(
    { id: 'usr-123', role: 'issuer' },
    'wrong-secret-key-000000000000000000',
    { algorithm: 'HS256', expiresIn: '1h' },
  );
  const res2 = await fetch(`${baseUrl}/test/protected`, {
    headers: { Authorization: `Bearer ${forgedToken}` },
  });
  assert.equal(res2.status, 401);
});

test('auth: 8. rejection of expired tokens returns 401', async () => {
  // Token created with immediate expiry in the past
  const expiredToken = jwt.sign(
    { id: 'usr-123', role: 'drafter' },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: -10 },
  );

  const res = await fetch(`${baseUrl}/test/protected`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });

  assert.equal(res.status, 401);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'Sign in again');
});

test('auth: 9. authentication middleware correctly enforces roles and sets actor context', async () => {
  const drafterToken = jwt.sign(
    { id: 'drafter-id', role: 'drafter' },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1h' },
  );
  const reviewerToken = jwt.sign(
    { id: 'reviewer-id', role: 'reviewer' },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1h' },
  );
  const issuerToken = jwt.sign(
    { id: 'issuer-id', role: 'issuer' },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1h' },
  );

  // Drafter accessing issuer-only route -> 403 Wrong role
  const resWrong = await fetch(`${baseUrl}/test/issuer-only`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(resWrong.status, 403);
  const dataWrong = (await resWrong.json()) as { error: string };
  assert.equal(dataWrong.error, 'Wrong role');

  // Issuer accessing issuer-only route -> 200 OK
  const resIssuer = await fetch(`${baseUrl}/test/issuer-only`, {
    headers: { Authorization: `Bearer ${issuerToken}` },
  });
  assert.equal(resIssuer.status, 200);
  const dataIssuer = (await resIssuer.json()) as { actor: Actor };
  assert.deepEqual(dataIssuer.actor, { id: 'issuer-id', role: 'issuer' });

  // Both drafter and reviewer allowed on /test/drafter-or-reviewer
  const resDrafterMulti = await fetch(`${baseUrl}/test/drafter-or-reviewer`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(resDrafterMulti.status, 200);

  const resReviewerMulti = await fetch(`${baseUrl}/test/drafter-or-reviewer`, {
    headers: { Authorization: `Bearer ${reviewerToken}` },
  });
  assert.equal(resReviewerMulti.status, 200);

  // Issuer blocked on /test/drafter-or-reviewer -> 403
  const resIssuerMulti = await fetch(`${baseUrl}/test/drafter-or-reviewer`, {
    headers: { Authorization: `Bearer ${issuerToken}` },
  });
  assert.equal(resIssuerMulti.status, 403);
});

test('auth: 10. rate limiter blocks on exceeding attempts and returns 429', async () => {
  const targetEmail = 'ratelimit-test@demo.local';

  // Issue 5 failed attempts (within max allowed)
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: 'wrong' }),
    });
    assert.equal(res.status, 401);
  }

  // 6th attempt should trigger 429 Too many attempts
  const resBlocked = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: targetEmail, password: 'wrong' }),
  });

  assert.equal(resBlocked.status, 429);
  const dataBlocked = (await resBlocked.json()) as { error: string };
  assert.equal(dataBlocked.error, 'Too many attempts. Try later.');
});
