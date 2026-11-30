import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { guard } from '../auth/guard.js';
import { sha256 } from '../crypto/sign.js';
import { checkToken } from '../timestamp/rfc3161.js';
import { tsaTrust } from '../timestamp/worker.js';
import { chosenAnchor } from './index.js';
import { recordMatches } from './check.js';
import { currentRecord } from './records.js';

export const proof = Router();

async function anchorStatus(key: string) {
  const item = await db.anchorItem.findUnique({
    where: { key },
    include: { batch: { include: { items: { orderBy: { position: 'asc' } } } } },
  });
  if (!item?.batch.ref) return 'not yet anchored';
  const matches = await recordMatches(
    await currentRecord(key),
    item.batch.items.map(anchorItem => anchorItem.record),
    item.position,
    item.batch.root,
  );
  if (!matches) return 'RECORD CHANGED SINCE ANCHORING';
  try {
    const confirmed = await chosenAnchor().confirm(item.batch.root, item.batch.ref);
    return confirmed ? `anchored (${item.batch.anchor})` : 'anchor could not be confirmed';
  } catch {
    return 'anchor could not be confirmed';
  }
}

async function stampStatus(subject: string, signature: string) {
  const timestamp = await db.timestamp.findUnique({ where: { subject } });
  if (!timestamp?.token) return 'not yet timestamped';
  const valid = await checkToken(sha256(signature), timestamp.token, tsaTrust());
  return valid ? 'timestamp valid' : 'TIMESTAMP INVALID';
}

proof.get('/proof/:id', guard(), async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return void res.status(400).json({ error: 'Bad document id' });
  const document = await db.document.findUnique({
    where: { id: id.data },
    include: { signatures: { where: { voidedAt: null } }, revocation: true },
  });
  if (!document) return void res.status(404).json({ error: 'Not found' });

  const timestamps = await Promise.all(document.signatures.map(async signature => ({
    role: String(signature.role),
    status: await stampStatus(signature.id, signature.signature),
  })));
  if (document.finalSignature) {
    timestamps.push({
      role: 'final',
      status: await stampStatus(`final:${document.id}`, document.finalSignature),
    });
  }
  res.json({
    anchorType: chosenAnchor().name,
    issued: await anchorStatus(`issued:${document.id}`),
    revoked: document.revocation ? await anchorStatus(`revoked:${document.id}`) : null,
    timestamps,
  });
});