import type { Prisma } from '@prisma/client';
import {
  alteredFields,
  buildEnvelope,
  certificateVersionOf,
  commit,
  estimateQrBytes,
  finalPayload,
  MAX_QR_BYTES,
  ROLES,
  stepPayload,
  type Commitment,
  type Fields,
  type StepSignature,
} from '@credence/shared';
import { db } from '../db.js';
import { loadPrivateKey } from '../crypto/keys.js';
import { sha256, signData } from '../crypto/sign.js';
import { appendAudit } from '../audit/log.js';
import { renderPdf } from '../pdf/render.js';
import type { Actor } from '../auth/guard.js';
import { check, REJECT_FROM, WorkflowError, type Action } from './workflow.js';

export async function createDocument(fields: Fields, actor: Actor) {
  if (estimateQrBytes(fields) > MAX_QR_BYTES) {
    throw new WorkflowError('Text is too long to fit in the QR. Shorten it.');
  }
  const { commitments, root } = await commit(fields);
  return db.$transaction(async tx => {
    const d = await tx.document.create({
      data: {
        fields,
        commitments: commitments.map(c => ({ ...c })),
        merkleRoot: root,
        createdById: actor.id,
      },
    });
    await appendAudit(tx, actor.id, 'create', d.id);
    return { id: d.id, status: d.status };
  });
}

export async function advance(docId: string, action: Action, actor: Actor) {
  // 1. Read, check and sign with no transaction open.
  const doc = await db.document.findUnique({
    where: { id: docId },
    include: { signatures: { where: { voidedAt: null } } },
  });
  if (!doc) throw new WorkflowError('Document not found');
  const step = check(action, doc.status, actor, doc.signatures.map(s => s.signerId));
  if (action === 'submit' && doc.createdById !== actor.id) {
    throw new WorkflowError('Only the creator can submit');
  }

  const fields = doc.fields as unknown as Fields;
  const commitments = doc.commitments as unknown as Commitment[];
  const altered = await alteredFields(fields, commitments);
  const salts = commitments.map(c => c.salt);
  if (altered.length || (await commit(fields, salts)).root !== doc.merkleRoot) {
    throw new WorkflowError(`Stored data was altered: ${altered.join(', ') || 'root'}`);
  }

  const key = await db.userKey.findFirst({ where: { userId: actor.id, retiredAt: null } });
  if (!key) throw new WorkflowError('No active signing key');
  const privateKey = loadPrivateKey(key.privateKeyEnc);

  const chain = [...doc.signatures].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  const mine = {
    role: step.role,
    signerId: actor.id,
    keyId: key.id,
    signedAt: new Date().toISOString(),
  };
  const version = certificateVersionOf(fields);
  const signature = signData(
    stepPayload(docId, doc.merkleRoot, mine, chain.at(-1)?.signature ?? null, version),
    privateKey,
  );

  // 2. For issue only: build QR, PDF and final signature. A failure writes nothing.
  let issued:
    | {
        pdf: Uint8Array;
        pdfHash: string;
        finalKeyId: string;
        finalSignature: string;
      }
    | undefined;
  if (action === 'issue') {
    if (version !== 2) {
      throw new WorkflowError('This draft uses the previous certificate format. Create it again.');
    }
    const all: StepSignature[] = [...chain, { ...mine, signature }];
    const qr = buildEnvelope(docId, fields, salts, doc.merkleRoot, all);
    const pdf = await renderPdf(fields, qr);
    const pdfHash = sha256(pdf);
    issued = {
      pdf: new Uint8Array(pdf),
      pdfHash,
      finalKeyId: key.id,
      finalSignature: signData(finalPayload(docId, doc.merkleRoot, pdfHash, version), privateKey),
    };
  }

  // 3. Short write transaction. The revision check rejects stale work.
  await db.$transaction(async tx => {
    const claimed = await tx.document.updateMany({
      where: { id: docId, revision: doc.revision },
      data: {
        status: step.to,
        revision: { increment: 1 },
        ...issued,
      } as Prisma.DocumentUncheckedUpdateManyInput,
    });
    if (claimed.count !== 1) throw new WorkflowError('Document changed. Reload and retry.');
    await tx.signature.create({ data: { documentId: docId, ...mine, signature } });
    await appendAudit(tx, actor.id, action, docId);
  });
  return { id: docId, status: step.to };
}

export async function reject(docId: string, actor: Actor) {
  const from = REJECT_FROM[actor.role];
  if (!from) throw new WorkflowError('Wrong role');
  await db.$transaction(async tx => {
    const moved = await tx.document.updateMany({
      where: { id: docId, status: from },
      data: { status: 'DRAFT', revision: { increment: 1 } },
    });
    if (moved.count !== 1) throw new WorkflowError('Nothing to reject');
    // Voided, never deleted, so the history stays.
    await tx.signature.updateMany({
      where: { documentId: docId, voidedAt: null },
      data: { voidedAt: new Date() },
    });
    await appendAudit(tx, actor.id, 'reject', docId);
  });
  return { id: docId, status: 'DRAFT' };
}
