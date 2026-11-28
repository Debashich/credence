import { test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../db.js';
import { appendAudit } from '../audit/log.js';
import { entryHash, GENESIS, verifyAuditChain, type Entry } from '../audit/verify.js';

function makeChain(n: number): Entry[] {
  const out: Entry[] = [];
  for (let seq = 1; seq <= n; seq++) {
    const e = {
      seq,
      at: `2026-11-28T10:00:0${seq}.000Z`,
      actorId: `user-${seq}`,
      action: 'create',
      docId: `doc-${seq}`,
      prevHash: out.at(-1)?.hash ?? GENESIS,
    };
    out.push({ ...e, hash: entryHash(e) });
  }
  return out;
}

test('audit: entryHash produces deterministic SHA-256 independent of key order', () => {
  const e1 = {
    seq: 1,
    at: '2026-11-28T00:00:00.000Z',
    actorId: 'u1',
    action: 'submit',
    docId: 'd1',
    prevHash: GENESIS,
  };
  const e2 = {
    prevHash: GENESIS,
    docId: 'd1',
    action: 'submit',
    actorId: 'u1',
    at: '2026-11-28T00:00:00.000Z',
    seq: 1,
  };
  assert.equal(entryHash(e1), entryHash(e2));
  assert.equal(entryHash(e1).length, 64);
});

test('audit: empty chain passes and returns GENESIS head', () => {
  const result = verifyAuditChain([]);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.head, GENESIS);
  }
});

test('audit: intact chain passes', () => {
  const c = makeChain(4);
  const result = verifyAuditChain(c);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.head, c[3].hash);
  }
});

test('audit: modification, deletion and reordering fail', () => {
  const c = makeChain(4);

  // Modification
  const modified = c.map(e => (e.seq === 2 ? { ...e, action: 'issue' } : e));
  const modResult = verifyAuditChain(modified);
  assert.equal(modResult.ok, false);
  if (!modResult.ok) {
    assert.equal(modResult.at, 2);
    assert.equal(modResult.reason, 'Entry was modified');
  }

  // Deletion
  const deleted = c.filter(e => e.seq !== 2);
  const delResult = verifyAuditChain(deleted);
  assert.equal(delResult.ok, false);
  if (!delResult.ok) {
    assert.equal(delResult.at, 2);
    assert.equal(delResult.reason, 'Missing or reordered entry');
  }

  // Reordering
  const reordered = [c[0], c[2], c[1], c[3]];
  const reorderResult = verifyAuditChain(reordered);
  assert.equal(reorderResult.ok, false);
  if (!reorderResult.ok) {
    assert.equal(reorderResult.at, 2);
    assert.equal(reorderResult.reason, 'Missing or reordered entry');
  }

  // Broken link
  const brokenLink = c.map(e => (e.seq === 3 ? { ...e, prevHash: 'bad-hash'.padStart(64, '0'), hash: entryHash({ ...e, prevHash: 'bad-hash'.padStart(64, '0') }) } : e));
  const brokenResult = verifyAuditChain(brokenLink);
  assert.equal(brokenResult.ok, false);
  if (!brokenResult.ok) {
    assert.equal(brokenResult.at, 3);
    assert.equal(brokenResult.reason, 'Broken link');
  }
});

test('audit: removed tail is caught only with a saved head', () => {
  const c = makeChain(4);
  assert.equal(verifyAuditChain(c.slice(0, 3)).ok, true);
  assert.equal(verifyAuditChain(c.slice(0, 3), c[3].hash).ok, false);
});

test('audit: appendAudit in database transaction creates verifiable hash chain', async () => {
  // Append entries in sequential transactions
  await db.$transaction(async tx => {
    await appendAudit(tx, 'test-actor-1', 'create', 'test-doc-1');
  });

  await db.$transaction(async tx => {
    await appendAudit(tx, 'test-actor-2', 'submit', 'test-doc-1');
  });

  const entries = await db.auditEntry.findMany({
    where: { docId: 'test-doc-1' },
    orderBy: { seq: 'asc' },
  });

  assert.ok(entries.length >= 2);

  // Read all entries in database and verify the entire chain
  const allEntries = await db.auditEntry.findMany({ orderBy: { seq: 'asc' } });
  const verification = verifyAuditChain(allEntries);
  assert.equal(verification.ok, true, 'Stored audit entries must form a valid intact chain');
});

test('audit: concurrent appendAudit transactions serialize correctly via advisory lock', async () => {
  // Run concurrent audit appends simultaneously
  await Promise.all([
    db.$transaction(async tx => {
      await appendAudit(tx, 'actor-concurrent-1', 'review', 'test-doc-concurrent');
    }),
    db.$transaction(async tx => {
      await appendAudit(tx, 'actor-concurrent-2', 'approve', 'test-doc-concurrent');
    }),
    db.$transaction(async tx => {
      await appendAudit(tx, 'actor-concurrent-3', 'issue', 'test-doc-concurrent');
    }),
  ]);

  const allEntries = await db.auditEntry.findMany({ orderBy: { seq: 'asc' } });
  const verification = verifyAuditChain(allEntries);
  assert.equal(verification.ok, true, 'Concurrent writes must remain strictly sequential and intact');

  // Verify sequences are strictly incrementing 1, 2, 3...
  for (let i = 0; i < allEntries.length; i++) {
    assert.equal(allEntries[i].seq, i + 1);
  }
});
