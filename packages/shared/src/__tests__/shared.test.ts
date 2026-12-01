import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonical,
  CanonicalError,
  CertificateFields,
  isCalendarDate,
  FIELD_NAMES,
  ROLES,
  commit,
  alteredFields,
  merkleRoot,
  leafHash,
  newSalt,
  generateMerkleProof,
  verifyMerkleProof,
  buildEnvelope,
  estimateQrBytes,
  verifyEnvelope,
  verifyBytes,
  stepPayload,
  finalPayload,
  PAGE,
  REGIONS,
  LABELS,
  rupeesInWords,
  sha256Hex,
  type Fields,
  type StepSignature,
  type TrustedKey,
} from '../index.js';

test('canonical: deterministic key ordering and equivalence', () => {
  const obj1 = { z: 1, a: 2, m: { c: 3, b: 4 } };
  const obj2 = { a: 2, m: { b: 4, c: 3 }, z: 1 };
  assert.equal(canonical(obj1), canonical(obj2));
  assert.equal(canonical(obj1), '{"a":2,"m":{"b":4,"c":3},"z":1}');
});

test('canonical: Unicode normalization and string handling', () => {
  // NFC vs NFD
  const nfc = 'café';
  const nfd = 'cafe\u0301';
  assert.equal(canonical({ key: nfc }), canonical({ key: nfd }));

  // Lone surrogate rejection
  assert.throws(() => canonical('test \uD800'), CanonicalError);
});

test('canonical: primitives and null', () => {
  assert.equal(canonical(null), 'null');
  assert.equal(canonical(true), 'true');
  assert.equal(canonical(false), 'false');
  assert.equal(canonical(12345), '12345');
  assert.equal(canonical('hello'), '"hello"');
});

test('canonical: strict rejection of invalid or unsafe types', () => {
  assert.throws(() => canonical(undefined), CanonicalError);
  assert.throws(() => canonical(NaN), CanonicalError);
  assert.throws(() => canonical(Infinity), CanonicalError);
  assert.throws(() => canonical(-Infinity), CanonicalError);
  assert.throws(() => canonical(10n), CanonicalError);
  assert.throws(() => canonical(() => {}), CanonicalError);
  assert.throws(() => canonical(Symbol('sym')), CanonicalError);
  assert.throws(() => canonical(new Date()), CanonicalError);
  assert.throws(() => canonical(new Map()), CanonicalError);
  assert.throws(() => canonical(new Set()), CanonicalError);
  assert.throws(() => canonical([, 1]), CanonicalError); // array holes

  // Circular reference
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.throws(() => canonical(circular), CanonicalError);

  // Duplicate keys after NFC normalization
  assert.throws(() => canonical({ 'é': 1, 'e\u0301': 2 }), CanonicalError);
});

test('certificate: schema validation and date constraints', () => {
  const valid: Fields = {
    kind: 'income',
    certificateNo: 'CERT-001',
    holderName: 'Alice Smith',
    guardianName: 'Bob Smith',
    address: '123 Main St, City',
    particular: '7000',
    issueDate: '2026-11-28',
  };

  const parsed = CertificateFields.safeParse(valid);
  assert.ok(parsed.success);

  // Extra field rejected (.strict())
  assert.equal(
    CertificateFields.safeParse({ ...valid, extraField: 'evil' }).success,
    false,
  );

  // Calendar dates validation
  assert.equal(isCalendarDate('2028-02-29'), true); // leap year
  assert.equal(isCalendarDate('2026-02-29'), false); // not leap year
  assert.equal(isCalendarDate('2026-13-01'), false); // invalid month
  assert.equal(isCalendarDate('2026-04-31'), false); // April has 30 days
  assert.equal(isCalendarDate('28-11-2026'), false); // wrong format
  assert.equal(isCalendarDate('invalid'), false);
  assert.equal(
    CertificateFields.safeParse({ ...valid, kind: 'income', particular: '7,000' }).success,
    false,
  );
  assert.equal(rupeesInWords('7000'), 'Rupees Seven Thousand Only');
  assert.equal(rupeesInWords('100000'), 'Rupees One Lakh Only');
});

test('commitments: generation and alteredFields detection', async () => {
  const fields: Fields = {
    kind: 'income',
    certificateNo: 'CERT-100',
    holderName: 'Debashish Sinha',
    particular: '7000',
    guardianName: 'Guardian Name',
    address: 'Kolkata, WB',
    issueDate: '2026-11-28',
  };

  const { commitments, root } = await commit(fields);
  assert.equal(commitments.length, FIELD_NAMES.length);
  assert.ok(root && typeof root === 'string');

  // No altered fields
  const unaltered = await alteredFields(fields, commitments);
  assert.deepEqual(unaltered, []);

  // One altered field
  const altered = await alteredFields(
    { ...fields, holderName: 'Imposter Name' },
    commitments,
  );
  assert.deepEqual(altered, ['holderName']);

  // Multiple altered fields
  const multiAltered = await alteredFields(
    { ...fields, holderName: 'Changed', address: 'Changed' },
    commitments,
  );
  assert.deepEqual(multiAltered, ['holderName', 'address']);
});

test('merkle: root determinism, single-leaf and empty-tree edge cases', async () => {
  const s1 = newSalt(), s2 = newSalt(), s3 = newSalt();
  const l1 = await leafHash('f1', 'v1', s1);
  const l2 = await leafHash('f2', 'v2', s2);
  const l3 = await leafHash('f3', 'v3', s3);

  // Determinism
  const r1 = await merkleRoot([l1, l2, l3]);
  const r2 = await merkleRoot([l1, l2, l3]);
  assert.equal(r1, r2);

  // Single leaf returns leaf itself
  const singleRoot = await merkleRoot([l1]);
  assert.equal(singleRoot, l1);

  // Empty tree throws
  await assert.rejects(async () => merkleRoot([]), /No leaves/);
});

test('merkle: proof generation and verification for all leaves', async () => {
  const leaves: string[] = [];
  for (let i = 0; i < 5; i++) {
    leaves.push(await leafHash(`field${i}`, `value${i}`, newSalt()));
  }

  const root = await merkleRoot(leaves);

  // Test proof for every leaf
  for (let i = 0; i < leaves.length; i++) {
    const proof = await generateMerkleProof(leaves, i);
    assert.equal(proof.leafIndex, i);
    assert.equal(proof.leafHash, leaves[i]);

    const isValid = await verifyMerkleProof(proof.leafHash, proof.steps, root);
    assert.equal(isValid, true, `Proof for leaf ${i} should be valid`);

    // Tampered leaf hash must fail
    const tamperedLeaf = await leafHash('tampered', 'tampered', newSalt());
    const isTamperedValid = await verifyMerkleProof(tamperedLeaf, proof.steps, root);
    assert.equal(isTamperedValid, false, 'Tampered leaf must fail verification');

    // Tampered step hash must fail
    if (proof.steps.length > 0) {
      const tamperedSteps = proof.steps.map((s, idx) =>
        idx === 0 ? { ...s, hash: 'badhash' } : s,
      );
      const isBadStepValid = await verifyMerkleProof(proof.leafHash, tamperedSteps, root);
      assert.equal(isBadStepValid, false, 'Tampered step must fail verification');
    }
  }

  // Out of bounds proof generation throws
  await assert.rejects(async () => generateMerkleProof(leaves, -1));
  await assert.rejects(async () => generateMerkleProof(leaves, 10));
});

test('crypto: Ed25519 signing and verification with WebCrypto', async () => {
  const keyPair = (await crypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;

  const spkiDer = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const spkiB64 = btoa(String.fromCharCode(...new Uint8Array(spkiDer)));

  const payload = { documentId: 'doc-123', value: 'approved' };
  const rawBytes = new TextEncoder().encode(canonical(payload));
  const signatureBytes = await crypto.subtle.sign(
    { name: 'Ed25519' },
    keyPair.privateKey,
    rawBytes as unknown as BufferSource,
  );
  const signatureB64u = btoa(String.fromCharCode(...new Uint8Array(signatureBytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  // Verify genuine signature
  const valid = await verifyBytes(payload, signatureB64u, spkiB64);
  assert.equal(valid, true);

  // Tampered payload fails
  const invalid = await verifyBytes({ ...payload, value: 'tampered' }, signatureB64u, spkiB64);
  assert.equal(invalid, false);

  // SHA-256 utility test
  const hash = await sha256Hex('credence');
  assert.equal(typeof hash, 'string');
  assert.equal(hash.length, 64);
});

test('envelope: build, QR size estimation, and payload schemas', async () => {
  const fields: Fields = {
    kind: 'domicile',
    certificateNo: 'RC-1',
    holderName: 'রিনা দাস',
    guardianName: 'অমল দাস',
    address: 'জলপাইগুড়ি',
    particular: 'জলপাইগুড়ি',
    issueDate: '2026-11-28',
  };

  const bytes = estimateQrBytes(fields);
  assert.ok(bytes > 0 && bytes <= 1500, `Estimated bytes ${bytes} exceeds limit`);

  const step = stepPayload('doc-1', 'root-hash', {
    role: 'drafter',
    signerId: 'u1',
    keyId: 'k1',
    signedAt: '2026-11-28T00:00:00.000Z',
  }, null);
  assert.equal(step.type, 'credence.step');
  assert.equal(step.prevSignature, null);

  const final = finalPayload('doc-1', 'root-hash', 'pdf-hash');
  assert.equal(final.type, 'credence.final');
  assert.equal(final.pdfHash, 'pdf-hash');
});

test('template: page dimensions, regions and labels completeness', () => {
  assert.equal(PAGE.w, 210);
  assert.equal(PAGE.h, 297);

  for (const name of FIELD_NAMES) {
    const region = REGIONS[name];
    assert.ok(region, `Region for ${name} should exist`);
    assert.ok(region.w > 0 && region.h > 0);
    assert.ok(region.x >= 0 && region.y >= 0);

    const label = LABELS[name];
    assert.ok(label && label.length > 0, `Label for ${name} should exist`);
  }
});
