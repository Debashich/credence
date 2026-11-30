// Runs beside the workflow, so an unreachable timestamp server never blocks signing.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../db.js';
import { sha256 } from '../crypto/sign.js';
import { httpSend, stamp } from './rfc3161.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

export const tsaTrust = () => {
  const caFile = process.env.TSA_CA_FILE;
  if (!caFile) throw new Error('TSA_CA_FILE is required for timestamp verification');
  return {
    caFile: resolve(projectRoot, caFile),
    untrustedFile: process.env.TSA_UNTRUSTED_FILE
      ? resolve(projectRoot, process.env.TSA_UNTRUSTED_FILE)
      : undefined,
  };
};

async function queueNew() {
  const signatures = await db.signature.findMany({ select: { id: true, signature: true } });
  const finals = await db.document.findMany({
    where: { finalSignature: { not: null } },
    select: { id: true, finalSignature: true },
  });
  await db.timestamp.createMany({
    skipDuplicates: true,
    data: [
      ...signatures.map(s => ({ subject: s.id, digest: sha256(s.signature) })),
      ...finals.map(d => ({ subject: `final:${d.id}`, digest: sha256(d.finalSignature!) })),
    ],
  });
}

export async function syncTimestamps() {
  await queueNew();
  const pending = await db.timestamp.findMany({
    where: { token: null },
    orderBy: { attempts: 'asc' },
    take: 10,
  });
  if (!pending.length) return;
  const url = process.env.TSA_URL;
  if (!url) throw new Error('TSA_URL is required to timestamp pending records');
  const trust = tsaTrust();
  for (const p of pending) {
    try {
      const token = await stamp(p.digest, httpSend(url!), trust);
      await db.timestamp.update({
        where: { subject: p.subject },
        data: { token: new Uint8Array(token), stampedAt: new Date(), lastError: null },
      });
    } catch (err) {
      await db.timestamp.update({
        where: { subject: p.subject },
        data: { attempts: { increment: 1 }, lastError: String(err).slice(0, 300) },
      });
    }
  }
}

export function startTimestamping(everyMs = 30_000) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await syncTimestamps();
    } catch (err) {
      console.error('Timestamping failed', err);
    } finally {
      busy = false;
    }
  };
  void run();
  setInterval(run, everyMs);
}