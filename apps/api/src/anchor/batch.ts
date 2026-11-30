import { merkleRoot, recordLeaf } from '@credence/shared';
import { db } from '../db.js';
import { currentRecord } from './records.js';
import type { Anchor } from './types.js';

async function newKeys() {
  const done = new Set((await db.anchorItem.findMany({ select: { key: true } }))
    .map(item => item.key));
  const issued = await db.document.findMany({
    where: { status: 'ISSUED' },
    select: { id: true },
  });
  const revoked = await db.revocation.findMany({ select: { documentId: true } });
  const head = await db.auditEntry.findFirst({ orderBy: { seq: 'desc' } });
  return [
    ...issued.map(document => `issued:${document.id}`),
    ...revoked.map(revocation => `revoked:${revocation.documentId}`),
    ...(head ? [`audit:${head.seq}`] : []),
  ].filter(key => !done.has(key));
}

export async function anchorPending(anchor: Anchor) {
  const keys = await newKeys();
  if (keys.length) {
    const records = await Promise.all(keys.map(currentRecord));
    const present = records.filter(
      (record): record is Record<string, string> => record !== null,
    );
    if (present.length !== keys.length) {
      throw new Error('An anchor record disappeared before the batch was created');
    }
    const leaves = await Promise.all(present.map(record => recordLeaf(record)));
    await db.anchorBatch.create({
      data: {
        root: await merkleRoot(leaves),
        anchor: anchor.name,
        items: {
          create: keys.map((key, position) => ({
            key,
            position,
            record: present[position],
          })),
        },
      },
    });
  }

  const waiting = await db.anchorBatch.findMany({
    where: { ref: null, anchor: anchor.name },
    orderBy: { createdAt: 'asc' },
  });
  for (const batch of waiting) {
    const ref = await anchor.publish(batch.root);
    await db.anchorBatch.update({ where: { id: batch.id }, data: { ref } });
  }
  return { added: keys.length, published: waiting.length };
}