import { canonical } from '@credence/shared';
import { sha256 } from '../crypto/sign.js';

export interface Entry {
  seq: number;
  at: string;
  actorId: string;
  action: string;
  docId: string;
  prevHash: string;
  hash: string;
}

export const GENESIS = '0'.repeat(64);

export function entryHash(e: Omit<Entry, 'hash'>): string {
  const { seq, at, actorId, action, docId, prevHash } = e;
  return sha256(canonical({ seq, at, actorId, action, docId, prevHash }));
}

export type AuditResult =
  | { ok: true; head: string }
  | { ok: false; at: number; reason: string };

// Pass expectedHead (saved elsewhere) to also detect removal of the latest entries.
export function verifyAuditChain(entries: Entry[], expectedHead?: string): AuditResult {
  let prev = GENESIS;
  for (const [i, e] of entries.entries()) {
    const at = i + 1;
    if (e.seq !== at) return { ok: false, at, reason: 'Missing or reordered entry' };
    if (e.prevHash !== prev) return { ok: false, at, reason: 'Broken link' };
    if (entryHash(e) !== e.hash) return { ok: false, at, reason: 'Entry was modified' };
    prev = e.hash;
  }
  if (expectedHead && prev !== expectedHead) {
    return { ok: false, at: entries.length, reason: 'Head mismatch' };
  }
  return { ok: true, head: prev };
}
