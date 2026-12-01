import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  alteredFields,
  buildEnvelope,
  canonical,
  CertificateFields,
  commit,
  estimateQrBytes,
  MAX_QR_BYTES,
  openRegistry,
  ROLES,
  stepPayload,
  verifyEnvelope,
  type Fields,
  type StepSignature,
  type TrustedKey,
} from '@credence/shared';
import { loadPrivateKey, newKeyPair } from '../crypto/keys.js';
import { signData } from '../crypto/sign.js';

process.env.KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64');

const fields: Fields = {
  kind: 'income',
  certificateNo: 'RC-1',
  holderName: 'রিনা দাস',
  guardianName: 'অমল দাস',
  address: 'জলপাইগুড়ি',
  particular: '7000',
  issueDate: '2026-11-28',
};

async function issued() {
  const { commitments, root } = await commit(fields);
  const keys: TrustedKey[] = [];
  const sigs: StepSignature[] = [];
  for (const [i, role] of ROLES.entries()) {
    const k = newKeyPair();
    keys.push({
      keyId: k.keyId,
      userId: `u${i}`,
      role,
      publicKey: k.publicKey,
      createdAt: '2026-01-01T00:00:00.000Z',
      retiredAt: null,
    });
    const s = {
      role,
      signerId: `u${i}`,
      keyId: k.keyId,
      signedAt: '2026-11-28T10:00:00.000Z',
    };
    const payload = stepPayload('doc-1', root, s, sigs.at(-1)?.signature ?? null);
    sigs.push({ ...s, signature: signData(payload, loadPrivateKey(k.privateKeyEnc)) });
  }
  const qr = buildEnvelope(
    'doc-1',
    fields,
    commitments.map(c => c.salt),
    root,
    sigs,
  );
  return { qr, keys, commitments };
}

test('canonical ignores key order and Unicode form', () => {
  assert.equal(canonical({ b: 1, a: 'é' }), canonical({ a: 'é', b: 1 }));
});

test('canonical rejects values that are not plain JSON', () => {
  const loop: Record<string, unknown> = {};
  loop.self = loop;
  for (const bad of [
    undefined,
    { a: undefined },
    NaN,
    Infinity,
    10n,
    new Date(),
    new Map(),
    [, 1],
    loop,
    '\uD800',
    { 'é': 1, 'é': 2 },
  ]) {
    assert.throws(() => canonical(bad));
  }
});

test('altered field is named', async () => {
  const { commitments } = await issued();
  assert.deepEqual(
    await alteredFields({ ...fields, holderName: 'রিতা দাস' }, commitments),
    ['holderName'],
  );
});

test('genuine envelope verifies', async () => {
  const { qr, keys } = await issued();
  assert.equal((await verifyEnvelope(qr, keys)).ok, true);
});

test('tampering and untrusted keys are refused', async () => {
  const { qr, keys } = await issued();
  const edit = (fn: (e: any) => void) => {
    const e = JSON.parse(qr);
    fn(e);
    return JSON.stringify(e);
  };
  for (const bad of [
    edit(e => {
      e.f[1] = 'Other';
    }),
    edit(e => {
      e.d = 'doc-2';
    }),
    edit(e => {
      [e.s[0], e.s[1]] = [e.s[1], e.s[0]];
    }),
    edit(e => {
      e.s.pop();
    }),
    'not json',
  ]) {
    assert.equal((await verifyEnvelope(bad, keys)).ok, false);
  }
  assert.equal((await verifyEnvelope(qr, keys.slice(1))).ok, false);
  const retired = keys.map(k => ({ ...k, retiredAt: '2026-06-01T00:00:00.000Z' }));
  assert.equal((await verifyEnvelope(qr, retired)).ok, false);
});

test('registry must be signed by the pinned key', async () => {
  const real = newKeyPair();
  const other = newKeyPair();
  const registry = { issuedAt: '2026-11-28T00:00:00.000Z', keys: [] };
  const file = {
    registry,
    signature: signData(registry, loadPrivateKey(real.privateKeyEnc)),
  };
  await openRegistry(file, real.publicKey);
  await assert.rejects(openRegistry(file, other.publicKey));
});

test('dates must exist', () => {
  assert.equal(
    CertificateFields.safeParse({ ...fields, issueDate: '2028-02-29' }).success,
    true,
  );
  for (const issueDate of ['2026-02-29', '2026-13-01', '2026-04-31', '28-11-2026']) {
    assert.equal(CertificateFields.safeParse({ ...fields, issueDate }).success, false);
  }
});

test('typical Bengali certificate fits the QR limit', () => {
  const bytes = estimateQrBytes(fields);
  console.log(`QR payload: ${bytes} bytes`);
  assert.ok(bytes <= MAX_QR_BYTES);
});
