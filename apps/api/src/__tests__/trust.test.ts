import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db.js';
import { app } from '../index.js';
import { advance, createDocument } from '../documents/service.js';
import { loadPrivateKey, newKeyPair } from '../crypto/keys.js';
import { anchorPending } from '../anchor/batch.js';
import { recordMatches } from '../anchor/check.js';
import { LogAnchor } from '../anchor/log.js';
import { currentRecord } from '../anchor/records.js';
import {
  buildEnvelope,
  commit,
  disclose,
  merkleProof,
  merkleRoot,
  recordLeaf,
  rootFromProof,
  ROLES,
  stepPayload,
  verifyDisclosure,
  type Fields,
  type StepSignature,
  type TrustedKey,
} from '@credence/shared';
import { checkToken, stamp, type Send } from '../timestamp/rfc3161.js';
import { syncTimestamps, tsaTrust } from '../timestamp/worker.js';
import { signData } from '../crypto/sign.js';
import { edistrict } from '../mock/routes.js';
import { toFields } from '../mock/adapter.js';

function tempDir(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'cred-tsa-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function localTsa(dir: string) {
  const ssl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
  writeFileSync(join(dir, 'ext.cnf'),
    'extendedKeyUsage=critical,timeStamping\nkeyUsage=critical,digitalSignature\n');
  writeFileSync(join(dir, 'tsa.cnf'), `[tsa]
default_tsa = t
[t]
serial = ${dir}/serial
signer_cert = ${dir}/tsa.crt
signer_key = ${dir}/tsa.key
signer_digest = sha256
default_policy = 1.2.3.4
digests = sha256
`);
  writeFileSync(join(dir, 'serial'), '01\n');
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
    '-subj', '/CN=Test CA', '-keyout', 'ca.key', '-out', 'ca.crt');
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=Test TSA',
    '-keyout', 'tsa.key', '-out', 'tsa.csr');
  ssl('x509', '-req', '-in', 'tsa.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key',
    '-CAcreateserial', '-days', '2', '-extfile', 'ext.cnf', '-out', 'tsa.crt');
  const send: Send = async query => {
    writeFileSync(join(dir, 'in.tsq'), query);
    ssl('ts', '-reply', '-config', 'tsa.cnf', '-queryfile', 'in.tsq', '-out', 'out.tsr');
    return readFileSync(join(dir, 'out.tsr'));
  };
  return { send, trust: { caFile: join(dir, 'ca.crt') } };
}

test('TSA trust paths resolve from the repository root', () => {
  const oldCa = process.env.TSA_CA_FILE;
  const oldUntrusted = process.env.TSA_UNTRUSTED_FILE;
  try {
    process.env.TSA_CA_FILE = 'tsa/cacert.pem';
    process.env.TSA_UNTRUSTED_FILE = 'tsa/tsa.crt';
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../');
    assert.deepEqual(tsaTrust(), {
      caFile: join(root, 'tsa/cacert.pem'),
      untrustedFile: join(root, 'tsa/tsa.crt'),
    });
  } finally {
    if (oldCa === undefined) delete process.env.TSA_CA_FILE;
    else process.env.TSA_CA_FILE = oldCa;
    if (oldUntrusted === undefined) delete process.env.TSA_UNTRUSTED_FILE;
    else process.env.TSA_UNTRUSTED_FILE = oldUntrusted;
  }
});

test('timestamp token is verified against digest and authority', async t => {
  const a = localTsa(tempDir(t)), b = localTsa(tempDir(t));
  const digest = createHash('sha256').update('signature').digest('hex');
  const other = createHash('sha256').update('different').digest('hex');
  const token = await stamp(digest, a.send, a.trust);
  assert.equal(await checkToken(digest, token, a.trust), true);
  assert.equal(await checkToken(other, token, a.trust), false);
  assert.equal(await checkToken(digest, token, b.trust), false);
  await assert.rejects(stamp(digest, a.send, b.trust));
});

test('timestamp worker persists a token only after authority verification', async t => {
  const tsa = localTsa(tempDir(t));
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(Buffer.from(chunk)));
    req.on('end', async () => {
      try {
        const reply = await tsa.send(Buffer.concat(chunks));
        res.writeHead(200, { 'Content-Type': 'application/timestamp-reply' });
        res.end(reply);
      } catch {
        res.writeHead(500).end();
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());

  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const oldUrl = process.env.TSA_URL;
  const oldCa = process.env.TSA_CA_FILE;
  process.env.TSA_URL = `http://127.0.0.1:${address.port}`;
  process.env.TSA_CA_FILE = tsa.trust.caFile;
  const subject = `worker-test:${randomUUID()}`;
  const digest = createHash('sha256').update(subject).digest('hex');
  t.after(async () => {
    if (oldUrl === undefined) delete process.env.TSA_URL;
    else process.env.TSA_URL = oldUrl;
    if (oldCa === undefined) delete process.env.TSA_CA_FILE;
    else process.env.TSA_CA_FILE = oldCa;
    await db.timestamp.deleteMany({ where: { subject } });
  });
  await db.timestamp.create({ data: { subject, digest, attempts: -1 } });

  await syncTimestamps();
  const saved = await db.timestamp.findUniqueOrThrow({ where: { subject } });
  assert.ok(saved.token);
  assert.equal(await checkToken(digest, saved.token, tsa.trust), true);
});

test('every leaf has a working proof, including odd tree sizes', async () => {
  for (let count = 1; count <= 7; count++) {
    const leaves = await Promise.all(
      [...Array(count).keys()].map(index => recordLeaf({ index })),
    );
    const root = await merkleRoot(leaves);
    for (let index = 0; index < count; index++) {
      assert.equal(await rootFromProof(leaves[index], await merkleProof(leaves, index)), root);
    }
  }
});

test('changed or missing records no longer match their anchored root', async () => {
  const records = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const leaves = await Promise.all(records.map(record => recordLeaf(record)));
  const root = await merkleRoot(leaves);
  assert.equal(await recordMatches({ id: 'b' }, records, 1, root), true);
  assert.equal(await recordMatches({ id: 'B' }, records, 1, root), false);
  assert.equal(await recordMatches(null, records, 1, root), false);
});

test('signed log confirms roots and detects edits', async t => {
  const file = join(tempDir(t), 'anchor.log');
  const log = new LogAnchor(file, loadPrivateKey(newKeyPair().privateKeyEnc));
  const firstRef = await log.publish('root-one');
  const secondRef = await log.publish('root-two');
  assert.equal(await log.confirm('root-one', firstRef), true);
  assert.equal(await log.confirm('root-two', firstRef), false);
  writeFileSync(file, readFileSync(file, 'utf8').replace('root-one', 'root-xxx'));
  assert.equal(await log.confirm('root-two', secondRef), false);
  await assert.rejects(log.publish('root-three'), /Anchor log is damaged/);
});

test('selective disclosure verifies shown fields without revealing hidden values', async () => {
  const fields: Fields = {
    kind: 'income',
    certificateNo: 'RC-1',
    holderName: 'Rina Das',
    guardianName: 'Amal Das',
    address: 'Jalpaiguri',
    particular: '7000',
    issueDate: '2026-11-28',
  };
  const { commitments, root } = await commit(fields);
  const keys: TrustedKey[] = [];
  const signatures: StepSignature[] = [];
  for (const [index, role] of ROLES.entries()) {
    const pair = newKeyPair();
    keys.push({
      keyId: pair.keyId,
      userId: `u${index}`,
      role,
      publicKey: pair.publicKey,
      createdAt: '2026-01-01T00:00:00.000Z',
      retiredAt: null,
    });
    const step = {
      role,
      signerId: `u${index}`,
      keyId: pair.keyId,
      signedAt: '2026-11-28T10:00:00.000Z',
    };
    const payload = stepPayload('d', root, step, signatures.at(-1)?.signature ?? null);
    signatures.push({
      ...step,
      signature: signData(payload, loadPrivateKey(pair.privateKeyEnc)),
    });
  }

  const envelope = JSON.parse(buildEnvelope(
    'd',
    fields,
    commitments.map(commitment => commitment.salt),
    root,
    signatures,
  ));
  const text = JSON.stringify(await disclose(envelope, ['holderName']));
  assert.ok(!text.includes('Amal Das') && !text.includes('Jalpaiguri'));

  const verified = await verifyDisclosure(text, keys);
  assert.deepEqual(verified.ok && verified.shown, { holderName: 'Rina Das' });
  assert.equal((await verifyDisclosure(text.replace('Rina', 'Rita'), keys)).ok, false);
  assert.equal((await verifyDisclosure(text, keys.slice(1))).ok, false);
  assert.equal((await verifyDisclosure('{"fields":[null]}', keys)).ok, false);
});

test('mock e-District adapter validates shape and route creates only a draft', async t => {
  const application = {
    applicationNo: '7',
    applicant: { name: 'A', guardian: 'B' },
    residence: { line: 'Ward 1', district: 'Jalpaiguri' },
    receivedOn: '2026-11-28',
  };
  assert.equal(toFields(application).certificateNo, 'MOCK-7');
  assert.throws(() => toFields({ ...application, receivedOn: '2026-02-30' }));
  assert.throws(() => toFields({ ...application, unexpected: true }));

  const app = express();
  app.use(express.json());
  app.use('/mock/edistrict', edistrict);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));

  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const drafter = await db.user.findUniqueOrThrow({
    where: { email: 'drafter@demo.local' },
  });
  const token = jwt.sign(
    { id: drafter.id, role: drafter.role },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256' },
  );
  const response = await fetch(`http://127.0.0.1:${address.port}/mock/edistrict/applications`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(application),
  });
  assert.equal(response.status, 201);
  const created = await response.json() as { source: string; status: string };
  assert.deepEqual({ source: created.source, status: created.status }, {
    source: 'MOCK',
    status: 'DRAFT',
  });
  const invalid = await fetch(`http://127.0.0.1:${address.port}/mock/edistrict/applications`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ...application, receivedOn: '2026-02-30' }),
  });
  assert.equal(invalid.status, 400);
});

test('proof endpoint reports missing timestamps and anchors honestly', async t => {
  const drafter = await db.user.findUniqueOrThrow({ where: { email: 'drafter@demo.local' } });
  const reviewer = await db.user.findUniqueOrThrow({ where: { email: 'reviewer@demo.local' } });
  const approver = await db.user.findUniqueOrThrow({ where: { email: 'approver@demo.local' } });
  const issuer = await db.user.findUniqueOrThrow({ where: { email: 'issuer@demo.local' } });
  const actors = [
    { id: drafter.id, role: drafter.role },
    { id: reviewer.id, role: reviewer.role },
    { id: approver.id, role: approver.role },
    { id: issuer.id, role: issuer.role },
  ];
  const fields: Fields = {
    kind: 'domicile',
    certificateNo: `PROOF-${randomUUID()}`,
    holderName: 'Test Holder',
    guardianName: 'Test Guardian',
    address: 'Test Address',
    particular: 'Jalpaiguri',
    issueDate: '2026-11-28',
  };
  const { id } = await createDocument(fields, actors[0]);
  for (const [index, action] of (['submit', 'review', 'approve', 'issue'] as const).entries()) {
    await advance(id, action, actors[index]);
  }

  const oldAnchor = process.env.ANCHOR;
  process.env.ANCHOR = 'log';
  t.after(() => {
    if (oldAnchor === undefined) delete process.env.ANCHOR;
    else process.env.ANCHOR = oldAnchor;
  });
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));

  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const token = jwt.sign(
    { id: issuer.id, role: issuer.role },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256' },
  );
  const response = await fetch(`http://127.0.0.1:${address.port}/proof/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200);
  const result = await response.json() as {
    issued: string;
    timestamps: { status: string }[];
  };
  assert.equal(result.issued, 'not yet anchored');
  assert.ok(result.timestamps.length >= 5);
  assert.ok(result.timestamps.every(timestamp => timestamp.status === 'not yet timestamped'));
});

test('anchor worker persists batches and references verifiable roots', async t => {
  const anchor = new LogAnchor(
    join(tempDir(t), 'anchor.log'),
    loadPrivateKey(newKeyPair().privateKeyEnc),
  );
  const result = await anchorPending(anchor);
  assert.ok(result.published > 0);

  const batch = await db.anchorBatch.findFirst({
    where: { anchor: 'log', ref: { not: null } },
    orderBy: { createdAt: 'desc' },
    include: { items: { orderBy: { position: 'asc' } } },
  });
  assert.ok(batch?.ref);
  assert.equal(await anchor.confirm(batch.root, batch.ref), true);
  assert.ok(batch.items.length > 0);
  const item = batch.items[0];
  assert.equal(await recordMatches(
    await currentRecord(item.key),
    batch.items.map(anchorItem => anchorItem.record),
    item.position,
    batch.root,
  ), true);
});