import { z } from 'zod';
import { canonical } from './canonical.js';
import {
  CERTIFICATE_VERSION,
  certificateVersionOf,
  fieldNamesOf,
  namesForVersion,
  ROLES,
  type Fields,
  type FieldsV1,
  type Role,
} from './certificate.js';
import { verifyBytes } from './crypto.js';
import { commit } from './merkle.js';

export const MAX_QR_BYTES = 1500;

export interface StepSignature {
  role: Role;
  signerId: string;
  keyId: string;
  signedAt: string;
  signature: string;
}

export interface Envelope {
  t: 'credence';
  v: 1;
  d: string; // document id
  cv: number; // certificate version
  f: string[]; // values, in FIELD_NAMES order
  x: string[]; // salts, same order
  r: string; // Merkle root
  s: [signerId: string, keyId: string, signedAt: string, signature: string][];
}

export const EnvelopeSchema = z
  .object({
    t: z.literal('credence'),
    v: z.literal(1),
    d: z.string().min(1),
    cv: z.number().int().positive(),
    f: z.array(z.string()).min(1),
    x: z.array(z.string()).min(1),
    r: z.string().min(1),
    s: z.array(z.tuple([z.string(), z.string(), z.string(), z.string()])),
  })
  .strict();

export interface TrustedKey {
  keyId: string;
  userId: string;
  role: Role;
  publicKey: string; // SPKI DER, base64
  createdAt: string;
  retiredAt: string | null;
}

export const TrustedKeySchema = z
  .object({
    keyId: z.string().min(1),
    userId: z.string().min(1),
    role: z.enum(ROLES),
    publicKey: z.string().min(1),
    createdAt: z.string().min(1),
    retiredAt: z.string().nullable(),
  })
  .strict();

// Exactly what each signer signs. Signer and verifier must both use these.
export const stepPayload = (
  docId: string,
  merkleRoot: string,
  s: Omit<StepSignature, 'signature'>,
  prevSignature: string | null,
  certificateVersion = CERTIFICATE_VERSION,
) => ({
  type: 'credence.step',
  certificateVersion,
  docId,
  merkleRoot,
  role: s.role,
  signerId: s.signerId,
  keyId: s.keyId,
  signedAt: s.signedAt,
  prevSignature,
});

export const finalPayload = (
  docId: string,
  merkleRoot: string,
  pdfHash: string,
  certificateVersion = CERTIFICATE_VERSION,
) => ({
  type: 'credence.final',
  certificateVersion,
  docId,
  merkleRoot,
  pdfHash,
});

export function buildEnvelope(
  docId: string,
  fields: Fields | FieldsV1,
  salts: string[],
  root: string,
  sigs: StepSignature[],
): string {
  const record = fields as Record<string, string>;
  const names = fieldNamesOf(record);
  const env: Envelope = {
    t: 'credence',
    v: 1,
    d: docId,
    cv: certificateVersionOf(record),
    f: names.map(n => record[n]),
    x: salts,
    r: root,
    s: sigs.map(s => [s.signerId, s.keyId, s.signedAt, s.signature]),
  };
  return JSON.stringify(env);
}

// Size with placeholder signatures, so oversize drafts are refused early.
export function estimateQrBytes(fields: Fields): number {
  const sig: StepSignature = {
    role: 'drafter',
    signerId: '0'.repeat(36),
    keyId: '0'.repeat(16),
    signedAt: new Date(0).toISOString(),
    signature: 'A'.repeat(86),
  };
  const text = buildEnvelope(
    '0'.repeat(36),
    fields,
    fieldNamesOf(fields).map(() => 'A'.repeat(22)),
    'A'.repeat(43),
    [sig, sig, sig, sig],
  );
  return new TextEncoder().encode(text).length;
}

export interface Registry {
  issuedAt: string;
  keys: TrustedKey[];
}

// The verifier pins pinnedPublicKey. Keys are never taken from the QR itself.
export async function openRegistry(
  file: { registry: Registry; signature: string },
  pinnedPublicKey: string,
): Promise<Registry> {
  if (!(await verifyBytes(file.registry, file.signature, pinnedPublicKey))) {
    throw new Error('Registry signature is invalid');
  }
  return file.registry;
}

export type CheckResult = { ok: true; env: Envelope } | { ok: false; reason: string };

export async function verifyEnvelope(
  text: string,
  keys: TrustedKey[],
): Promise<CheckResult> {
  const fail = (reason: string): CheckResult => ({ ok: false, reason });
  try {
    const parsed = JSON.parse(text);
    const parsedEnv = EnvelopeSchema.safeParse(parsed);
    if (!parsedEnv.success) {
      return fail('Unsupported format');
    }
    const env = parsedEnv.data as Envelope;
    const names = namesForVersion(env.cv);
    if (env.t !== 'credence' || env.v !== 1 || !names) {
      return fail('Unsupported format');
    }
    if (env.f.length !== names.length || env.x.length !== names.length) {
      return fail('Wrong field count');
    }
    const fields = Object.fromEntries(names.map((n, i) => [n, env.f[i]])) as Fields | FieldsV1;
    if ((await commit(fields, env.x)).root !== env.r) return fail('Fields do not match root');
    if (env.s.length !== ROLES.length) return fail('Need four signatures');
    if (new Set(env.s.map(s => s[0])).size !== ROLES.length) return fail('Repeated signer');

    let prev: string | null = null;
    for (const [i, [signerId, keyId, signedAt, signature]] of env.s.entries()) {
      const role = ROLES[i];
      const k = keys.find(x => x.keyId === keyId);
      if (!k || k.userId !== signerId || k.role !== role) return fail(`Untrusted ${role} key`);
      if (signedAt < k.createdAt || (k.retiredAt && signedAt > k.retiredAt)) {
        return fail(`${role} key was not active`);
      }
      const payload = stepPayload(env.d, env.r, { role, signerId, keyId, signedAt }, prev, env.cv);
      if (!(await verifyBytes(payload, signature, k.publicKey))) {
        return fail(`Bad ${role} signature`);
      }
      prev = signature;
    }
    return { ok: true, env };
  } catch {
    return fail('Unreadable data');
  }
}

export { verifyBytes };
