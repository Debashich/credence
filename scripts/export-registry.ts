// Writes the signed list of trusted public keys. Phase 2 serves this to verifiers.
import { writeFileSync } from 'node:fs';
import { db } from '../apps/api/src/db.js';
import { loadPrivateKey } from '../apps/api/src/crypto/keys.js';
import { signData } from '../apps/api/src/crypto/sign.js';

const keys = await db.userKey.findMany({ include: { user: true } });
const registry = {
  issuedAt: new Date().toISOString(),
  keys: keys.map(k => ({
    keyId: k.id,
    userId: k.userId,
    role: k.user.role,
    publicKey: k.publicKey,
    createdAt: k.createdAt.toISOString(),
    retiredAt: k.retiredAt?.toISOString() ?? null,
  })),
};
const signature = signData(registry, loadPrivateKey(process.env.REGISTRY_KEY_ENC!));
writeFileSync('registry.json', JSON.stringify({ registry, signature }, null, 2));
await db.$disconnect();
console.log(`Exported ${keys.length} keys`);
