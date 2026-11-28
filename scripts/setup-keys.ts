// Prints secrets for .env. Run once and keep the output private.
import { randomBytes } from 'node:crypto';
import { newKeyPair } from '../apps/api/src/crypto/keys.js';

const master = randomBytes(32).toString('base64');
process.env.KEY_ENCRYPTION_KEY = master;
const registry = newKeyPair();

console.log(`JWT_SECRET=${randomBytes(32).toString('base64url')}`);
console.log(`KEY_ENCRYPTION_KEY=${master}`);
console.log(`REGISTRY_KEY_ENC=${registry.privateKeyEnc}`);
console.log(`REGISTRY_PUBLIC_KEY=${registry.publicKey}`);
