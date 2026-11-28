import bcrypt from 'bcryptjs';
import { ROLES } from '@credence/shared';
import { db } from '../apps/api/src/db.js';
import { newKeyPair } from '../apps/api/src/crypto/keys.js';

const password = process.env.SEED_PASSWORD;
if (!password || password.length < 10) throw new Error('SEED_PASSWORD needs 10+ characters');

for (const role of ROLES) {
  const email = `${role}@demo.local`;
  const user = await db.user.upsert({
    where: { email },
    update: {},
    create: { email, role, passwordHash: await bcrypt.hash(password, 10) },
  });
  const active = await db.userKey.findFirst({ where: { userId: user.id, retiredAt: null } });
  if (!active) {
    const k = newKeyPair();
    await db.userKey.create({
      data: {
        id: k.keyId,
        userId: user.id,
        publicKey: k.publicKey,
        privateKeyEnc: k.privateKeyEnc,
      },
    });
  }
}
await db.$disconnect();
console.log('Seeded four users');
