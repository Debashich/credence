import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  randomBytes,
} from 'node:crypto';

function master(): Buffer {
  const k = Buffer.from(process.env.KEY_ENCRYPTION_KEY ?? '', 'base64');
  if (k.length !== 32) throw new Error('KEY_ENCRYPTION_KEY must be 32 bytes');
  return k;
}

export const keyIdOf = (spkiB64: string): string =>
  createHash('sha256').update(Buffer.from(spkiB64, 'base64')).digest('hex').slice(0, 16);

export function newKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', master(), iv);
  const body = Buffer.concat([
    c.update(privateKey.export({ type: 'pkcs8', format: 'der' })),
    c.final(),
  ]);
  return {
    keyId: keyIdOf(spki),
    publicKey: spki,
    privateKeyEnc: Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'),
  };
}

export function loadPrivateKey(enc: string) {
  const b = Buffer.from(enc, 'base64');
  const d = createDecipheriv('aes-256-gcm', master(), b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(12, 28));
  const der = Buffer.concat([d.update(b.subarray(28)), d.final()]);
  return createPrivateKey({ key: der, type: 'pkcs8', format: 'der' });
}
