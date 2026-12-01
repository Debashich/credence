import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
import { createServer, type Server } from 'node:http';
import jwt from 'jsonwebtoken';
import express, { type Express } from 'express';
import { db } from '../db.js';
import { auth } from '../auth/routes.js';
import { documents } from '../documents/routes.js';
import { onError } from '../index.js';

let server: Server;
let baseUrl: string;

let drafterToken: string;
let reviewerToken: string;
let approverToken: string;
let issuerToken: string;
let drafterId: string;

const validFields = {
  kind: 'income',
  certificateNo: 'RC-2026-HTTP',
  holderName: 'শ্রেয়সী দত্ত',
  guardianName: 'রবীন্দ্রনাথ ভট্টাচার্য্য',
  address: 'ওয়ার্ড ৫, জলপাইগুড়ি',
  particular: '7000',
  issueDate: '2026-11-28',
};

before(async () => {
  // Set up test server mounting routes and error handler exactly as in index.ts
  const app: Express = express();
  app.use(express.json({ limit: '20kb' }));
  app.use('/auth', auth);
  app.use('/documents', documents);
  app.use(onError);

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

  // Query seeded users
  const drafter = await db.user.findUnique({ where: { email: 'drafter@demo.local' } });
  const reviewer = await db.user.findUnique({ where: { email: 'reviewer@demo.local' } });
  const approver = await db.user.findUnique({ where: { email: 'approver@demo.local' } });
  const issuer = await db.user.findUnique({ where: { email: 'issuer@demo.local' } });

  assert.ok(drafter && reviewer && approver && issuer);
  drafterId = drafter.id;

  const sign = (id: string, role: string) =>
    jwt.sign({ id, role }, process.env.JWT_SECRET!, { algorithm: 'HS256', expiresIn: '8h' });

  drafterToken = sign(drafter.id, drafter.role);
  reviewerToken = sign(reviewer.id, reviewer.role);
  approverToken = sign(approver.id, approver.role);
  issuerToken = sign(issuer.id, issuer.role);
});

after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  await db.$disconnect();
});

test('routes: authentication required on document endpoints', async () => {
  // Missing token
  const res1 = await fetch(`${baseUrl}/documents`);
  assert.equal(res1.status, 401);

  // Invalid token
  const res2 = await fetch(`${baseUrl}/documents`, {
    headers: { Authorization: 'Bearer bad-token' },
  });
  assert.equal(res2.status, 401);
});

test('routes: parameter validation rejects non-UUID document IDs with 400', async () => {
  const res = await fetch(`${baseUrl}/documents/not-a-uuid`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(res.status, 400);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'Bad document id');
});

test('routes: role restrictions enforced on POST /documents', async () => {
  // Reviewer attempting to create a draft -> 403 Wrong role
  const res = await fetch(`${baseUrl}/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${reviewerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(validFields),
  });
  assert.equal(res.status, 403);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'Wrong role');
});

test('routes: validation errors on POST /documents return 400', async () => {
  // Missing required fields
  const res = await fetch(`${baseUrl}/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${drafterToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ certificateNo: 'TEST' }),
  });
  assert.equal(res.status, 400);
  const data = (await res.json()) as { error: string };
  assert.ok(data.error);
});

test('routes: full lifecycle progression and PDF retrieval via HTTP endpoints', async () => {
  // 1. Drafter creates document
  const createRes = await fetch(`${baseUrl}/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${drafterToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(validFields),
  });
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()) as { id: string; status: string };
  assert.ok(created.id);
  assert.equal(created.status, 'DRAFT');

  // 2. GET /documents lists the created document
  const listRes = await fetch(`${baseUrl}/documents`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(listRes.status, 200);
  const list = (await listRes.json()) as Array<{ id: string; status: string }>;
  assert.ok(list.some((d) => d.id === created.id));

  // 3. GET /documents/:id retrieves document details
  const getRes = await fetch(`${baseUrl}/documents/${created.id}`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(getRes.status, 200);
  const detail = (await getRes.json()) as { id: string; status: string; signatures: unknown[] };
  assert.equal(detail.id, created.id);
  assert.equal(detail.status, 'DRAFT');
  assert.equal(detail.signatures.length, 0);

  // 4. Attempting to get PDF before issuance returns 404 Not issued
  const pdfNotIssuedRes = await fetch(`${baseUrl}/documents/${created.id}/pdf`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(pdfNotIssuedRes.status, 404);
  const pdfNotIssuedData = (await pdfNotIssuedRes.json()) as { error: string };
  assert.equal(pdfNotIssuedData.error, 'Not issued');

  // 5. Submit by drafter
  const submitRes = await fetch(`${baseUrl}/documents/${created.id}/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(submitRes.status, 200);
  const submitted = (await submitRes.json()) as { id: string; status: string };
  assert.equal(submitted.status, 'IN_REVIEW');

  // 6. Review by reviewer
  const reviewRes = await fetch(`${baseUrl}/documents/${created.id}/review`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${reviewerToken}` },
  });
  assert.equal(reviewRes.status, 200);
  const reviewed = (await reviewRes.json()) as { id: string; status: string };
  assert.equal(reviewed.status, 'IN_APPROVAL');

  // 7. Approve by approver
  const approveRes = await fetch(`${baseUrl}/documents/${created.id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${approverToken}` },
  });
  assert.equal(approveRes.status, 200);
  const approved = (await approveRes.json()) as { id: string; status: string };
  assert.equal(approved.status, 'READY_TO_ISSUE');

  // 8. Issue by issuer
  const issueRes = await fetch(`${baseUrl}/documents/${created.id}/issue`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${issuerToken}` },
  });
  assert.equal(issueRes.status, 200);
  const issued = (await issueRes.json()) as { id: string; status: string };
  assert.equal(issued.status, 'ISSUED');

  // 9. GET /documents/:id/pdf now returns the PDF binary
  const pdfRes = await fetch(`${baseUrl}/documents/${created.id}/pdf`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
  const pdfBytes = await pdfRes.arrayBuffer();
  assert.ok(pdfBytes.byteLength > 0);
});

test('routes: workflow actions reject unexpected request bodies with 400', async () => {
  // Create document
  const createRes = await fetch(`${baseUrl}/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${drafterToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(validFields),
  });
  const created = (await createRes.json()) as { id: string };

  // Submit with non-empty body
  const res = await fetch(`${baseUrl}/documents/${created.id}/submit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${drafterToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ unexpectedField: 'bad' }),
  });
  assert.equal(res.status, 400);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'No body expected');
});

test('routes: reject route sets status to DRAFT and is reflected in document detail', async () => {
  // Create and submit
  const createRes = await fetch(`${baseUrl}/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${drafterToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(validFields),
  });
  const created = (await createRes.json()) as { id: string };

  await fetch(`${baseUrl}/documents/${created.id}/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${drafterToken}` },
  });

  // Reviewer rejects
  const rejectRes = await fetch(`${baseUrl}/documents/${created.id}/reject`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${reviewerToken}` },
  });
  assert.equal(rejectRes.status, 200);
  const rejected = (await rejectRes.json()) as { id: string; status: string };
  assert.equal(rejected.status, 'DRAFT');

  // Verify GET /documents/:id shows voided signature
  const getRes = await fetch(`${baseUrl}/documents/${created.id}`, {
    headers: { Authorization: `Bearer ${drafterToken}` },
  });
  assert.equal(getRes.status, 200);
  const detail = (await getRes.json()) as {
    status: string;
    signatures: Array<{ role: string; voidedAt: string | null }>;
  };
  assert.equal(detail.status, 'DRAFT');
  assert.equal(detail.signatures.length, 1);
  assert.ok(detail.signatures[0].voidedAt, 'Previous signature must be marked voided');
});

test('routes: WorkflowError maps to 409 Conflict', async () => {
  // Create document in DRAFT status
  const createRes = await fetch(`${baseUrl}/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${drafterToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(validFields),
  });
  const created = (await createRes.json()) as { id: string };

  // Attempting to review a DRAFT document (out of order transition)
  const res = await fetch(`${baseUrl}/documents/${created.id}/review`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${reviewerToken}` },
  });
  assert.equal(res.status, 409);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'Cannot review from DRAFT');
});

test('routes: malformed JSON payload maps to 400 Invalid JSON', async () => {
  const res = await fetch(`${baseUrl}/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${drafterToken}`,
      'Content-Type': 'application/json',
    },
    body: '{"invalid-json: ',
  });
  assert.equal(res.status, 400);
  const data = (await res.json()) as { error: string };
  assert.equal(data.error, 'Invalid JSON');
});
