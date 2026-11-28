import { canonical } from './canonical.js';
import { fromB64u } from './merkle.js';

/**
 * Verify an Ed25519 signature against canonical JSON data using WebCrypto.
 * Suitable for both server-side and browser verification without private keys.
 */
export async function verifyBytes(
  data: unknown,
  signature: string,
  spkiB64: string,
): Promise<boolean> {
  try {
    const spki = Uint8Array.from(atob(spkiB64), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      'spki',
      spki,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      key,
      fromB64u(signature) as unknown as BufferSource,
      new TextEncoder().encode(canonical(data)) as unknown as BufferSource,
    );
  } catch {
    return false;
  }
}

/**
 * Compute SHA-256 hash in hex format using WebCrypto.
 */
export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}
