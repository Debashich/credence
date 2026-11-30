import { Router } from 'express';
import { z } from 'zod';
import type { TrustBundle } from '@credence/shared';
import { db } from '../db.js';
import { guard } from '../auth/guard.js';
import { loadPrivateKey } from '../crypto/keys.js';
import { signData } from '../crypto/sign.js';
import { appendAudit } from '../audit/log.js';
import { WorkflowError } from '../documents/workflow.js';

export const trust = Router();

const Id = z.string().uuid();
const Revoke = z.object({ reason: z.string().trim().min(3).max(200) }).strict();

// Public: contains only public keys and ids of revoked documents.
trust.get('/trust', async (_req, res) => {
  const keys = await db.userKey.findMany({ include: { user: { select: { role: true } } } });
  const revoked = await db.revocation.findMany({ select: { documentId: true } });
  const bundle: TrustBundle = {
    issuedAt: new Date().toISOString(),
    keys: keys.map((k) => ({
      keyId: k.id,
      userId: k.userId,
      role: k.user.role,
      publicKey: k.publicKey,
      createdAt: k.createdAt.toISOString(),
      retiredAt: k.retiredAt?.toISOString() ?? null,
    })),
    revoked: revoked.map((r) => r.documentId),
  };
  const signature = signData(bundle, loadPrivateKey(process.env.REGISTRY_KEY_ENC!));
  res.set('Cache-Control', 'no-store').json({ bundle, signature });
});

trust.post('/documents/:id/revoke', guard('issuer'), async (req, res) => {
  const id = Id.safeParse(req.params.id);
  const body = Revoke.safeParse(req.body);
  if (!id.success || !body.success) {
    return void res.status(400).json({ error: 'A reason of 3 to 200 characters is needed' });
  }
  await db.$transaction(async (tx) => {
    const doc = await tx.document.findUnique({
      where: { id: id.data },
      select: { status: true, revocation: true },
    });
    if (doc?.status !== 'ISSUED') throw new WorkflowError('Only issued documents can be revoked');
    if (doc.revocation) throw new WorkflowError('Already revoked');
    await tx.revocation.create({
      data: {
        documentId: id.data,
        reason: body.data.reason,
        revokedById: res.locals.actor.id,
      },
    });
    await appendAudit(tx, res.locals.actor.id, 'revoke', id.data);
  });
  res.json({ id: id.data, revoked: true });
});
