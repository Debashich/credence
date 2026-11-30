// Signed append-only file. Honest alternative to a blockchain for one organisation.
import { appendFile, readFile } from 'node:fs/promises';
import { verify, createPublicKey, type KeyObject } from 'node:crypto';
import { canonical } from '@credence/shared';
import { sha256, signData } from '../crypto/sign.js';
import type { Anchor } from './types.js';

interface Line { seq: number; root: string; at: string; prev: string; signature: string }

export class LogAnchor implements Anchor {
  readonly name = 'log' as const;
  constructor(private file: string, private key: KeyObject) {}

  private async read(): Promise<Line[]> {
    try {
      const text = await readFile(this.file, 'utf8');
      return text.split('\n').filter(Boolean).map(line => JSON.parse(line) as Line);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
  }

  private intact(lines: Line[]) {
    const publicKey = createPublicKey(this.key);
    let previous = '';
    return lines.every((line, index) => {
      const { signature, ...body } = line;
      const valid = body.seq === index + 1 && body.prev === previous
        && verify(null, Buffer.from(canonical(body)), publicKey,
          Buffer.from(signature, 'base64url'));
      previous = sha256(canonical(line));
      return valid;
    });
  }

  async publish(root: string) {
    const lines = await this.read();
    if (!this.intact(lines)) throw new Error('Anchor log is damaged');
    const last = lines.at(-1);
    const body = {
      seq: lines.length + 1,
      root,
      at: new Date().toISOString(),
      prev: last ? sha256(canonical(last)) : '',
    };
    await appendFile(this.file,
      `${JSON.stringify({ ...body, signature: signData(body, this.key) })}\n`);
    return String(body.seq);
  }

  async confirm(root: string, ref: string) {
    const lines = await this.read();
    const seq = Number(ref);
    return this.intact(lines) && Number.isSafeInteger(seq) && seq > 0
      && lines[seq - 1]?.root === root;
  }
}