import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  acceptBundle,
  compareField,
  squareToQuad,
  verdict,
  warpPixels,
  type Pt,
  type TrustBundle,
} from '@credence/shared';
import { loadPrivateKey, newKeyPair } from '../crypto/keys.js';
import { signData } from '../crypto/sign.js';

process.env.KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64');

test('field comparison never accepts a doubtful reading', () => {
  assert.equal(compareField('Rina Das', ' rina  das\n', 95), 'MATCH');
  assert.equal(compareField('Rina Das', 'Rita Das', 95), 'MISMATCH');
  assert.equal(compareField('2026-11-28', '2026-11-23', 95), 'MISMATCH');
  assert.equal(compareField('Rina Das', 'Rina Das', 40), 'UNREADABLE');
  assert.equal(compareField('Rina Das', '', 99), 'UNREADABLE');
  assert.equal(compareField('Rina Das', 'Rina Das', NaN), 'UNREADABLE');
});

test('verdict order', () => {
  assert.equal(verdict(false, true, ['MATCH']), 'INVALID SIGNATURE');
  assert.equal(verdict(true, true, ['MATCH']), 'REVOKED');
  assert.equal(verdict(true, false, ['UNREADABLE', 'MISMATCH']), 'TAMPERED');
  assert.equal(verdict(true, false, ['MATCH', 'UNREADABLE']), 'NEEDS MANUAL CHECK');
  assert.equal(verdict(true, false, []), 'NEEDS MANUAL CHECK');
  assert.equal(verdict(true, false, ['MATCH']), 'VERIFIED');
});

test('warp maps the corners', () => {
  const q: Pt[] = [
    [10, 12],
    [200, 20],
    [190, 300],
    [5, 280],
  ];
  const map = squareToQuad(q);
  ([[0, 0], [1, 0], [1, 1], [0, 1]] as Pt[]).forEach(([u, v], i) => {
    map(u, v).forEach((n, j) => assert.ok(Math.abs(n - q[i][j]) < 1e-6));
  });
  assert.throws(() => squareToQuad([[0, 0], [0, 0], [0, 0], [0, 0]]));
});

test('warp copies pixels', () => {
  const src = new Uint8ClampedArray([1, 1, 1, 255, 2, 2, 2, 255, 3, 3, 3, 255, 4, 4, 4, 255]);
  const out = warpPixels(src, 2, 2, [[0, 0], [1, 0], [1, 1], [0, 1]], 2, 2);
  assert.deepEqual(Array.from(out), Array.from(src));
});

test('forged and older trust data are not accepted', async () => {
  const reg = newKeyPair(),
    other = newKeyPair();
  const make = (issuedAt: string, revoked: string[], key = reg) => {
    const bundle: TrustBundle = { issuedAt, keys: [], revoked };
    return { bundle, signature: signData(bundle, loadPrivateKey(key.privateKeyEnc)) };
  };
  const newer = make('2026-11-28T10:00:00.000Z', ['d1']);
  const older = make('2026-11-27T10:00:00.000Z', []);
  const cached = await acceptBundle(newer, reg.publicKey);
  assert.deepEqual((await acceptBundle(older, reg.publicKey, cached)).revoked, ['d1']);
  await assert.rejects(acceptBundle(make('2026-12-01T00:00:00.000Z', [], other), reg.publicKey));
  const edited = { ...newer, bundle: { ...newer.bundle, revoked: [] } };
  await assert.rejects(acceptBundle(edited, reg.publicKey));
});
