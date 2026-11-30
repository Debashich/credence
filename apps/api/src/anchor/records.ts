import { db } from '../db.js';

export async function currentRecord(key: string): Promise<Record<string, string> | null> {
  const separator = key.indexOf(':');
  if (separator < 0) return null;
  const type = key.slice(0, separator);
  const id = key.slice(separator + 1);
  if (!id) return null;

  if (type === 'issued') {
    const document = await db.document.findUnique({
      where: { id },
      select: { pdfHash: true, merkleRoot: true, finalSignature: true },
    });
    return document?.pdfHash ? {
      type,
      docId: id,
      pdfHash: document.pdfHash,
      merkleRoot: document.merkleRoot,
      finalSignature: document.finalSignature!,
    } : null;
  }
  if (type === 'revoked') {
    const revocation = await db.revocation.findUnique({ where: { documentId: id } });
    return revocation
      ? { type, docId: id, at: revocation.revokedAt.toISOString() }
      : null;
  }
  if (type === 'audit' && /^\d+$/.test(id)) {
    const entry = await db.auditEntry.findUnique({ where: { seq: Number(id) } });
    return entry ? { type, seq: id, hash: entry.hash } : null;
  }
  return null;
}