import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Fields } from '@credence/shared';
import { db } from '../db.js';
import { createDocument, advance, reject } from '../documents/service.js';
import { WorkflowError } from '../documents/workflow.js';
import type { Actor } from '../auth/guard.js';

// Load .env if present and process.env.KEY_ENCRYPTION_KEY is missing
if (!process.env.KEY_ENCRYPTION_KEY) {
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

let drafterActor: Actor;
let reviewerActor: Actor;
let approverActor: Actor;
let issuerActor: Actor;

const validFields: Fields = {
  kind: 'income',
  certificateNo: 'RC-2026-TEST',
  holderName: 'শ্রেয়সী দত্ত',
  guardianName: 'রবীন্দ্রনাথ ভট্টাচার্য্য',
  address: 'ওয়ার্ড ৫, জলপাইগুড়ি',
  particular: '7000',
  issueDate: '2026-11-28',
};

before(async () => {
  const drafter = await db.user.findUnique({ where: { email: 'drafter@demo.local' } });
  const reviewer = await db.user.findUnique({ where: { email: 'reviewer@demo.local' } });
  const approver = await db.user.findUnique({ where: { email: 'approver@demo.local' } });
  const issuer = await db.user.findUnique({ where: { email: 'issuer@demo.local' } });

  assert.ok(drafter && reviewer && approver && issuer, 'Seed demo users must exist in DB');

  drafterActor = { id: drafter.id, role: drafter.role };
  reviewerActor = { id: reviewer.id, role: reviewer.role };
  approverActor = { id: approver.id, role: approver.role };
  issuerActor = { id: issuer.id, role: issuer.role };
});

after(async () => {
  await db.$disconnect();
});

test('service: createDocument creates draft with commitments and audit record', async () => {
  const doc = await createDocument(validFields, drafterActor);
  assert.ok(doc.id);
  assert.equal(doc.status, 'DRAFT');

  // Verify DB record
  const saved = await db.document.findUnique({ where: { id: doc.id } });
  assert.ok(saved);
  assert.equal(saved.status, 'DRAFT');
  assert.equal(saved.createdById, drafterActor.id);
  assert.ok(saved.merkleRoot);
  assert.equal(saved.revision, 0);

  // Verify audit entry created
  const audit = await db.auditEntry.findFirst({
    where: { docId: doc.id, action: 'create' },
  });
  assert.ok(audit, 'Audit log must record create event');
  assert.equal(audit.actorId, drafterActor.id);
});

test('service: createDocument rejects oversize fields that exceed MAX_QR_BYTES', async () => {
  const oversizeFields: Fields = {
    ...validFields,
    address: 'A'.repeat(2000),
  };
  await assert.rejects(
    async () => createDocument(oversizeFields, drafterActor),
    (err: unknown) =>
      err instanceof WorkflowError &&
      err.message === 'Text is too long to fit in the QR. Shorten it.',
  );
});

test('service: advance submit enforces creator-only submission', async () => {
  const doc = await createDocument(validFields, drafterActor);

  // Create another drafter actor
  const otherDrafter: Actor = { id: 'other-drafter-id-999', role: 'drafter' };

  await assert.rejects(
    async () => advance(doc.id, 'submit', otherDrafter),
    (err: unknown) =>
      err instanceof WorkflowError &&
      err.message === 'Only the creator can submit',
  );
});

test('service: advance transitions document through full lifecycle with signatures and audit', async () => {
  // 1. Create document
  const doc = await createDocument(validFields, drafterActor);

  // 2. Submit by drafter
  const submitted = await advance(doc.id, 'submit', drafterActor);
  assert.equal(submitted.status, 'IN_REVIEW');

  // Verify signature and audit for submit
  const sigSubmit = await db.signature.findFirst({
    where: { documentId: doc.id, role: 'drafter', voidedAt: null },
  });
  assert.ok(sigSubmit);
  assert.equal(sigSubmit.signerId, drafterActor.id);

  const auditSubmit = await db.auditEntry.findFirst({
    where: { docId: doc.id, action: 'submit' },
  });
  assert.ok(auditSubmit);

  // 3. Review by reviewer
  const reviewed = await advance(doc.id, 'review', reviewerActor);
  assert.equal(reviewed.status, 'IN_APPROVAL');

  const sigReview = await db.signature.findFirst({
    where: { documentId: doc.id, role: 'reviewer', voidedAt: null },
  });
  assert.ok(sigReview);
  assert.equal(sigReview.signerId, reviewerActor.id);

  // 4. Approve by approver
  const approved = await advance(doc.id, 'approve', approverActor);
  assert.equal(approved.status, 'READY_TO_ISSUE');

  const sigApprove = await db.signature.findFirst({
    where: { documentId: doc.id, role: 'approver', voidedAt: null },
  });
  assert.ok(sigApprove);
  assert.equal(sigApprove.signerId, approverActor.id);

  // 5. Issue by issuer
  const issued = await advance(doc.id, 'issue', issuerActor);
  assert.equal(issued.status, 'ISSUED');

  const issuedDoc = await db.document.findUnique({ where: { id: doc.id } });
  assert.ok(issuedDoc);
  assert.equal(issuedDoc.status, 'ISSUED');
  assert.ok(issuedDoc.pdf, 'PDF must be stored');
  assert.ok(issuedDoc.pdfHash, 'PDF hash must be stored');
  assert.ok(issuedDoc.finalSignature, 'Final signature must be present');
  assert.ok(issuedDoc.finalKeyId, 'Final key ID must be present');

  // Verify all 4 active signatures exist
  const allSigs = await db.signature.findMany({
    where: { documentId: doc.id, voidedAt: null },
  });
  assert.equal(allSigs.length, 4);
});

test('service: advance detects tampering with stored fields', async () => {
  const doc = await createDocument(validFields, drafterActor);

  // Direct tamper of stored field in DB without updating commitments
  const tamperedFields = { ...validFields, holderName: 'জালিয়াতি নাম' };
  await db.document.update({
    where: { id: doc.id },
    data: { fields: tamperedFields },
  });

  await assert.rejects(
    async () => advance(doc.id, 'submit', drafterActor),
    (err: unknown) =>
      err instanceof WorkflowError &&
      err.message.startsWith('Stored data was altered: holderName'),
  );
});

test('service: reject resets status to DRAFT, voids signatures, and preserves history', async () => {
  // 1. Create and advance to IN_REVIEW
  const doc = await createDocument(validFields, drafterActor);
  await advance(doc.id, 'submit', drafterActor);

  const beforeRejectSigs = await db.signature.findMany({
    where: { documentId: doc.id, voidedAt: null },
  });
  assert.equal(beforeRejectSigs.length, 1);

  // 2. Reject by reviewer
  const rejected = await reject(doc.id, reviewerActor);
  assert.equal(rejected.status, 'DRAFT');

  // Verify document status reset in DB
  const dbDoc = await db.document.findUnique({ where: { id: doc.id } });
  assert.ok(dbDoc);
  assert.equal(dbDoc.status, 'DRAFT');

  // Verify previous signature was voided, NOT deleted
  const activeSigs = await db.signature.findMany({
    where: { documentId: doc.id, voidedAt: null },
  });
  assert.equal(activeSigs.length, 0);

  const voidedSigs = await db.signature.findMany({
    where: { documentId: doc.id, NOT: { voidedAt: null } },
  });
  assert.equal(voidedSigs.length, 1);

  // Verify audit entry for reject
  const rejectAudit = await db.auditEntry.findFirst({
    where: { docId: doc.id, action: 'reject' },
  });
  assert.ok(rejectAudit);
  assert.equal(rejectAudit.actorId, reviewerActor.id);
});

test('service: reject refuses unauthorized roles and invalid states', async () => {
  const doc = await createDocument(validFields, drafterActor);

  // Drafter cannot reject -> Wrong role
  await assert.rejects(
    async () => reject(doc.id, drafterActor),
    (err: unknown) =>
      err instanceof WorkflowError && err.message === 'Wrong role',
  );

  // Reviewer rejecting a DRAFT document -> Nothing to reject
  await assert.rejects(
    async () => reject(doc.id, reviewerActor),
    (err: unknown) =>
      err instanceof WorkflowError && err.message === 'Nothing to reject',
  );
});
