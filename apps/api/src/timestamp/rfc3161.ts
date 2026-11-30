// RFC 3161 using the openssl command line, which must be installed on the server.
import { execFile, spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export type Send = (query: Buffer) => Promise<Buffer>;
export interface TsaTrust { caFile: string; untrustedFile?: string }

export const httpSend = (url: string): Send => query => new Promise((resolve, reject) => {
  const child = spawn('curl', [
    '--silent',
    '--fail',
    '--connect-timeout', '5',
    '--max-time', '10',
    '--header', 'Content-Type: application/timestamp-query',
    '--data-binary', '@-',
    '--url', url,
  ], { stdio: ['pipe', 'pipe', 'ignore'] });
  const chunks: Buffer[] = [];
  let size = 0;
  let finished = false;
  const fail = (error: Error) => {
    if (finished) return;
    finished = true;
    child.kill();
    reject(error);
  };
  child.on('error', error => fail(new Error(`Unable to start curl for TSA request: ${error.message}`)));
  child.stdout.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > 1024 * 1024) return fail(new Error('TSA response exceeds 1 MiB'));
    chunks.push(chunk);
  });
  child.stdin.on('error', error => fail(new Error(`Unable to send TSA request: ${error.message}`)));
  child.on('close', code => {
    if (finished) return;
    finished = true;
    if (code !== 0) return reject(new Error(`TSA request failed (curl exit ${code ?? 'unknown'})`));
    resolve(Buffer.concat(chunks));
  });
  child.stdin.end(query);
});

async function inTemp<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'tsa-'));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const trustArgs = (t: TsaTrust) => [
  '-CAfile', t.caFile, ...(t.untrustedFile ? ['-untrusted', t.untrustedFile] : []),
];

function validateDigest(digestHex: string) {
  if (!/^[\da-f]{64}$/i.test(digestHex)) throw new Error('Expected a SHA-256 digest in hex');
}

async function validateTrust(trust: TsaTrust) {
  await access(trust.caFile);
  if (trust.untrustedFile) await access(trust.untrustedFile);
}

// Returns the token only if it matches our request and chains to the trusted CA.
export async function stamp(digestHex: string, send: Send, trust: TsaTrust): Promise<Buffer> {
  validateDigest(digestHex);
  await validateTrust(trust);
  return inTemp(async dir => {
    const q = join(dir, 'q.tsq'), r = join(dir, 'r.tsr');
    await run('openssl', ['ts', '-query', '-digest', digestHex, '-sha256', '-cert', '-out', q]);
    const token = await send(await readFile(q));
    await writeFile(r, token);
    await run('openssl', ['ts', '-verify', '-queryfile', q, '-in', r, ...trustArgs(trust)]);
    return token;
  });
}

export async function checkToken(digestHex: string, token: Uint8Array, trust: TsaTrust) {
  validateDigest(digestHex);
  await validateTrust(trust);
  return inTemp(async dir => {
    const r = join(dir, 'r.tsr');
    await writeFile(r, token);
    try {
      await run('openssl', ['ts', '-verify', '-digest', digestHex, '-in', r, ...trustArgs(trust)]);
      return true;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (typeof code === 'number') return false;
      throw err;
    }
  });
}