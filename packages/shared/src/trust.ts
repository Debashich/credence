import type { Registry } from './envelope.js';
import { verifyBytes } from './envelope.js';

// The Phase 1 registry plus the revoked document ids, signed together.
export interface TrustBundle extends Registry {
  revoked: string[];
}
export interface SignedBundle {
  bundle: TrustBundle;
  signature: string;
}

// Returns the bundle to keep. Forged or older bundles never replace a cached one.
export async function acceptBundle(
  file: SignedBundle,
  pinnedPublicKey: string,
  cached?: TrustBundle,
): Promise<TrustBundle> {
  if (!(await verifyBytes(file.bundle, file.signature, pinnedPublicKey))) {
    throw new Error('Trust data signature is invalid');
  }
  if (cached && file.bundle.issuedAt < cached.issuedAt) return cached;
  return file.bundle;
}
