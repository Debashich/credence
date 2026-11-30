import { canonical } from './canonical.js';
import { hash, merkleRoot, fromB64u, toB64u } from './merkle.js';

export interface ProofStep { side: 'left' | 'right'; hash: string }

export const recordLeaf = async (record: unknown) =>
  toB64u(await hash(0, new TextEncoder().encode(canonical(record))));

const parent = async (left: string, right: string) =>
  toB64u(await hash(1, new Uint8Array([...fromB64u(left), ...fromB64u(right)])));

export async function merkleProof(leaves: string[], index: number): Promise<ProofStep[]> {
  if (!leaves.length || index < 0 || index >= leaves.length) throw new Error('No such leaf');
  const proof: ProofStep[] = [];
  let level = leaves;
  let position = index;
  while (level.length > 1) {
    const sibling = position % 2 ? position - 1 : position + 1;
    if (sibling < level.length) {
      proof.push({ side: position % 2 ? 'left' : 'right', hash: level[sibling] });
    }
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? await parent(level[i], level[i + 1]) : level[i]);
    }
    level = next;
    position = Math.floor(position / 2);
  }
  return proof;
}

export async function rootFromProof(leaf: string, proof: ProofStep[]) {
  let current = leaf;
  for (const step of proof) {
    current = step.side === 'left'
      ? await parent(step.hash, current)
      : await parent(current, step.hash);
  }
  return current;
}

export { merkleRoot };