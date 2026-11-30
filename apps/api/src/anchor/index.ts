import { loadPrivateKey } from '../crypto/keys.js';
import { BesuAnchor } from './besu.js';
import { LogAnchor } from './log.js';
import type { Anchor } from './types.js';

export function chosenAnchor(): Anchor {
  const name = process.env.ANCHOR ?? 'log';
  if (name === 'besu') {
    return new BesuAnchor(process.env.BESU_URL ?? '', process.env.BESU_PRIVATE_KEY ?? '');
  }
  if (name !== 'log') throw new Error(`Unsupported anchor: ${name}`);
  const key = process.env.REGISTRY_KEY_ENC;
  if (!key) throw new Error('REGISTRY_KEY_ENC is required for the log anchor');
  return new LogAnchor('anchor.log', loadPrivateKey(key));
}

export { LogAnchor } from './log.js';
export { anchorPending } from './batch.js';