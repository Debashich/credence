import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  buildEnvelope, commit, evaluateLineage, measureWhitespaceInk, ROLES, stepPayload,
  type Fields, type FieldName, type FieldStatus, type StepSignature, type TrustedKey,
} from '@credence/shared';
import { loadPrivateKey, newKeyPair } from '../crypto/keys.js';
import { signData } from '../crypto/sign.js';

process.env.KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64');

test('lineage fractures at exact broken boundary', async () => {
  const fields: Fields = {
    certificateNo: 'MS-2026-99', holderName: 'Rina Das', guardianName: 'Amal Das',
    address: 'Siliguri', issueDate: '2026-11-28', kind: 'domicile', particular: 'Siliguri',
  };
  const { commitments, root } = await commit(fields);
  const keys: TrustedKey[] = [], sigs: StepSignature[] = [];
  for (const [i, role] of ROLES.entries()) {
    const k = newKeyPair();
    keys.push({ keyId: k.keyId, userId: `u${i}`, role, publicKey: k.publicKey,
      createdAt: '2026-01-01T00:00:00.000Z', retiredAt: null });
    const s = { role, signerId: `u${i}`, keyId: k.keyId, signedAt: '2026-11-28T10:00:00.000Z' };
    const payload = stepPayload('doc-99', root, s, sigs.at(-1)?.signature ?? null);
    sigs.push({ ...s, signature: signData(payload, loadPrivateKey(k.privateKeyEnc)) });
  }
  const env = JSON.parse(buildEnvelope('doc-99', fields, commitments.map(c => c.salt), root, sigs));

  // 1. Genuine passes all 5 crypto/trust nodes
  const ok = await evaluateLineage(env, keys, []);
  assert.equal(ok.fracturedAt, null);

  // 2. Swapped approver signature fractures at 'reviewer' and skips downstream
  const swapped = structuredClone(env);
  [swapped.s[1], swapped.s[2]] = [swapped.s[2], swapped.s[1]];
  const badChain = await evaluateLineage(swapped, keys, []);
  assert.equal(badChain.fracturedAt, 'reviewer');
  assert.equal(badChain.nodes.find(n => n.id === 'issuer')?.status, 'SKIPPED');

  // 3. Altered printed paper fractures only at 'paper'
  const badPaper = await evaluateLineage(env, keys, [], undefined, {
    statuses: {
      certificateNo: 'MATCH',
      holderName: 'MISMATCH',
      guardianName: 'MATCH',
      address: 'MATCH',
      issueDate: 'MATCH',
      kind: 'MATCH',
      particular: 'MATCH',
    } satisfies Record<FieldName, FieldStatus>,
    ocrValues: { ...fields, holderName: 'Rita Das' },
  });
  assert.equal(badPaper.fracturedAt, 'paper');
});

test('whitespace ink detector catches unauthorized marks', () => {
  const blank = new Uint8ClampedArray(210 * 297 * 4).fill(255);
  assert.equal(measureWhitespaceInk(blank, 210, 297), 0);
  // Paint dark pixels in top-right margin (x=170, y=50) outside allowed boxes
  for (let y = 45; y < 70; y++) {
    for (let x = 165; x < 190; x++) {
      const i = (y * 210 + x) * 4;
      blank[i] = blank[i + 1] = blank[i + 2] = 0;
    }
  }
  assert.ok(measureWhitespaceInk(blank, 210, 297) > 1);
});

test('whitespace ink detector excludes the v1 certificate field layout', () => {
  const pixels = new Uint8ClampedArray(210 * 297 * 4).fill(255);
  for (let y = 40; y < 54; y++) {
    for (let x = 70; x < 120; x++) {
      const i = (y * 210 + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
    }
  }

  assert.equal(measureWhitespaceInk(pixels, 210, 297, 1), 0);
  assert.ok(measureWhitespaceInk(pixels, 210, 297, 2) > 0);
});