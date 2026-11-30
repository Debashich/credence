// Generates four validator keys and the genesis file. Needs Docker.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const image = process.env.BESU_IMAGE ?? 'hyperledger/besu:24.12.2';
const directory = resolve('chain');
const generated = resolve(directory, 'generated');
rmSync(generated, { recursive: true, force: true });

const user = process.getuid
  ? ['--user', `${process.getuid()}:${process.getgid()}`]
  : [];
execFileSync('docker', [
  'run', '--rm', ...user,
  '-v', `${directory}:/work`,
  image,
  'operator', 'generate-blockchain-config',
  '--config-file=/work/qbft.json',
  '--to=/work/generated',
  '--private-key-file-name=key',
], { stdio: 'inherit' });

const keysDirectory = resolve(generated, 'keys');
const keys = readdirSync(keysDirectory).sort();
if (keys.length !== 4) throw new Error(`Expected four validator keys; got ${keys.length}`);
const enodes = [];
keys.forEach((address, index) => {
  const node = resolve(generated, `node${index + 1}`);
  mkdirSync(node, { recursive: true });
  cpSync(resolve(keysDirectory, address), node, { recursive: true });
  const publicKey = readFileSync(resolve(node, 'key.pub'), 'utf8').trim().replace(/^0x/, '');
  enodes.push(`enode://${publicKey}@172.28.0.${11 + index}:30303`);
});
writeFileSync(resolve(generated, 'static-nodes.json'), JSON.stringify(enodes, null, 2));
console.log('Chain files ready in chain/generated');