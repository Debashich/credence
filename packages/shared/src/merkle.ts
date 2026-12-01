import { canonical } from './canonical.js';
import { fieldNamesOf, type FieldName, type Fields, type FieldsV1 } from './certificate.js';

export interface Commitment {
  name: FieldName;
  salt: string;
  hash: string;
}

export interface MerkleProofStep {
  position: 'left' | 'right';
  hash: string;
}

export interface MerkleProof {
  leafIndex: number;
  leafHash: string;
  steps: MerkleProofStep[];
}

export const toB64u = (b: Uint8Array): string =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export const fromB64u = (s: string): Uint8Array =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// The first byte separates leaves (0) from inner nodes (1) to prevent second-preimage attacks.
export async function hash(prefix: number, data: Uint8Array): Promise<Uint8Array> {
  const input = new Uint8Array(data.length + 1);
  input[0] = prefix;
  input.set(data, 1);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', input as unknown as BufferSource));
}

export const newSalt = (): string => toB64u(crypto.getRandomValues(new Uint8Array(16)));

export async function leafHash(name: string, value: string, salt: string): Promise<string> {
  return toB64u(await hash(0, new TextEncoder().encode(canonical([name, salt, value]))));
}

export async function merkleRoot(leaves: string[]): Promise<string> {
  if (!leaves.length) throw new Error('No leaves');
  let level: Uint8Array[] = leaves.map(fromB64u);
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const right = level[i + 1];
      if (!right) {
        next.push(level[i]);
        continue;
      } // odd node moves up unchanged
      next.push(await hash(1, new Uint8Array([...level[i], ...right])));
    }
    level = next;
  }
  return toB64u(level[0]);
}

export async function commit(
  fields: Fields | FieldsV1,
  salts?: string[],
): Promise<{ commitments: Commitment[]; root: string }> {
  const record = fields as Record<string, string>;
  const commitments: Commitment[] = [];
  for (const [i, name] of fieldNamesOf(record).entries()) {
    const salt = salts?.[i] ?? newSalt();
    commitments.push({ name, salt, hash: await leafHash(name, record[name], salt) });
  }
  return { commitments, root: await merkleRoot(commitments.map(c => c.hash)) };
}

// Names the fields whose current value no longer matches the stored commitment.
export async function alteredFields(
  fields: Record<string, string>,
  commitments: Commitment[],
): Promise<FieldName[]> {
  const out: FieldName[] = [];
  for (const c of commitments) {
    if ((await leafHash(c.name, fields[c.name] ?? '', c.salt)) !== c.hash) {
      out.push(c.name);
    }
  }
  return out;
}

// Generate an audit proof for a specific leaf index
export async function generateMerkleProof(
  leaves: string[],
  leafIndex: number,
): Promise<MerkleProof> {
  if (!leaves.length) throw new Error('No leaves');
  if (leafIndex < 0 || leafIndex >= leaves.length) {
    throw new Error(`Leaf index ${leafIndex} out of bounds (0-${leaves.length - 1})`);
  }

  const steps: MerkleProofStep[] = [];
  const leafHashVal = leaves[leafIndex];
  let currentIndex = leafIndex;
  let level: Uint8Array[] = leaves.map(fromB64u);

  while (level.length > 1) {
    const isOdd = currentIndex % 2 === 1;
    if (isOdd) {
      const leftSibling = level[currentIndex - 1];
      steps.push({ position: 'left', hash: toB64u(leftSibling) });
    } else {
      if (currentIndex + 1 < level.length) {
        const rightSibling = level[currentIndex + 1];
        steps.push({ position: 'right', hash: toB64u(rightSibling) });
      }
      // If no right sibling, the odd node is promoted unchanged without adding a step
    }

    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const right = level[i + 1];
      if (!right) {
        next.push(level[i]);
        continue;
      }
      next.push(await hash(1, new Uint8Array([...level[i], ...right])));
    }
    level = next;
    currentIndex = Math.floor(currentIndex / 2);
  }

  return {
    leafIndex,
    leafHash: leafHashVal,
    steps,
  };
}

// Verify a Merkle proof against an expected Merkle root
export async function verifyMerkleProof(
  leafHashVal: string,
  steps: MerkleProofStep[],
  expectedRoot: string,
): Promise<boolean> {
  try {
    let current = fromB64u(leafHashVal);
    for (const step of steps) {
      const sibling = fromB64u(step.hash);
      if (step.position === 'left') {
        current = await hash(1, new Uint8Array([...sibling, ...current]));
      } else if (step.position === 'right') {
        current = await hash(1, new Uint8Array([...current, ...sibling]));
      } else {
        return false;
      }
    }
    return toB64u(current) === expectedRoot;
  } catch {
    return false;
  }
}
