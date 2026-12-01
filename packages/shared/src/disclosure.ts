// Shows chosen fields only. Works because all four roles signed the Merkle root.
import { z } from 'zod';
import { namesForVersion, ROLES, type FieldName } from './certificate.js';
import { leafHash, merkleRoot } from './merkle.js';
import { stepPayload, verifyBytes, type Envelope, type TrustedKey } from './envelope.js';

export interface Disclosure {
  t: 'credence.disclosure';
  v: 1;
  d: string;
  r: string;
  fields: ({ value: string; salt: string } | { hash: string })[];
  s: Envelope['s'];
}

const FieldSchema = z.union([
  z.object({ value: z.string(), salt: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).strict(),
  z.object({ hash: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict(),
]);
const SignatureSchema = z.tuple([z.string(), z.string(), z.string(), z.string()]);
const DisclosureSchema = z.object({
  t: z.literal('credence.disclosure'),
  v: z.literal(1),
  d: z.string().min(1),
  r: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  fields: z.array(FieldSchema).min(1),
  s: z.array(SignatureSchema),
}).strict();

function namesOf(count: number) {
  const version = count === 5 ? 1 : count === 7 ? 2 : 0;
  return namesForVersion(version);
}

export async function disclose(env: Envelope, show: FieldName[]): Promise<Disclosure> {
  const names = namesOf(env.f.length);
  if (!names) throw new Error('Unknown field requested');
  const allowed = new Set<string>(names);
  if (show.some(name => !allowed.has(name))) throw new Error('Unknown field requested');
  const selected = new Set<string>(show);
  const fields: Disclosure['fields'] = [];
  for (const [index, name] of names.entries()) {
    fields.push(selected.has(name)
      ? { value: env.f[index], salt: env.x[index] }
      : { hash: await leafHash(name, env.f[index], env.x[index]) });
  }
  return { t: 'credence.disclosure', v: 1, d: env.d, r: env.r, fields, s: env.s };
}

export type DisclosureResult =
  | { ok: true; docId: string; shown: Partial<Record<FieldName, string>>; names: FieldName[] }
  | { ok: false; reason: string };

export async function verifyDisclosure(
  text: string,
  keys: TrustedKey[],
): Promise<DisclosureResult> {
  const fail = (reason: string): DisclosureResult => ({ ok: false, reason });
  try {
    const parsed = DisclosureSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return fail('Unreadable data');
    const disclosure = parsed.data;
    const names = namesOf(disclosure.fields.length);
    if (!names) return fail('Wrong field count');
    const shown: Partial<Record<FieldName, string>> = {};
    const leaves: string[] = [];

    for (const [index, name] of names.entries()) {
      const field = disclosure.fields[index];
      if ('value' in field) {
        shown[name] = field.value;
        leaves.push(await leafHash(name, field.value, field.salt));
      } else {
        leaves.push(field.hash);
      }
    }
    if ((await merkleRoot(leaves)) !== disclosure.r) return fail('Fields do not match root');
    if (disclosure.s.length !== ROLES.length) return fail('Need four signatures');
    if (new Set(disclosure.s.map(signature => signature[0])).size !== ROLES.length) {
      return fail('Repeated signer');
    }

    let previous: string | null = null;
    for (const [index, [signerId, keyId, signedAt, signature]] of disclosure.s.entries()) {
      const role = ROLES[index];
      const key = keys.find(candidate => candidate.keyId === keyId);
      if (!key || key.userId !== signerId || key.role !== role) {
        return fail(`Untrusted ${role} key`);
      }
      if (signedAt < key.createdAt || (key.retiredAt && signedAt > key.retiredAt)) {
        return fail(`${role} key was not active`);
      }
      const payload = stepPayload(
        disclosure.d,
        disclosure.r,
        { role, signerId, keyId, signedAt },
        previous,
        names.length === 5 ? 1 : 2,
      );
      if (!(await verifyBytes(payload, signature, key.publicKey))) {
        return fail(`Bad ${role} signature`);
      }
      previous = signature;
    }
    return { ok: true, docId: disclosure.d, shown, names: [...names] };
  } catch {
    return fail('Unreadable data');
  }
}