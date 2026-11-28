import { createHash, sign, type KeyObject } from 'node:crypto';
import { canonical } from '@credence/shared';

// Ed25519 hashes internally, so the algorithm argument is null.
export const signData = (data: unknown, key: KeyObject): string =>
  sign(null, Buffer.from(canonical(data)), key).toString('base64url');

export const sha256 = (data: string | Uint8Array): string =>
  createHash('sha256').update(data).digest('hex');
