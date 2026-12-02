import {
  namesForVersion,
  roleLabel,
  ROLES,
  type FieldName,
  type Fields,
  type FieldsV1,
} from './certificate.js';
import { commit } from './merkle.js';
import { stepPayload, verifyBytes, type Envelope, type TrustedKey } from './envelope.js';
import type { FieldStatus } from './compare.js';

export type NodeStatus = 'PASS' | 'FAIL' | 'SKIPPED' | 'PENDING';

export interface LineageNode {
  id: 'merkle' | 'drafter' | 'reviewer' | 'approver' | 'issuer' | 'anchor' | 'paper';
  label: string;
  status: NodeStatus;
  hashPreview: string;
  detail: string;
  evidence?: { expected?: string; actual?: string; signedAt?: string; keyId?: string };
}

export interface PaperCheck {
  statuses: Partial<Record<FieldName, FieldStatus>>;
  ocrValues: Partial<Record<FieldName, string>>;
  whitespaceAnomalyScore?: number; // 0..100; >25 flags pasted photo / fake stamp
}

export async function evaluateLineage(
  env: Envelope,
  keys: TrustedKey[],
  revoked: string[],
  anchorInfo?: { confirmed: boolean; ref: string; anchorType: string },
  paper?: PaperCheck,
): Promise<{ nodes: LineageNode[]; fracturedAt: LineageNode['id'] | null }> {
  const nodes: LineageNode[] = [];
  let broken = false;

  // Node 0: Salted Merkle Field Tree
  const fieldNames = namesForVersion(env.cv);
  if (!fieldNames) throw new Error(`Unsupported certificate version: ${env.cv}`);
  const fieldValues: Record<string, string> = Object.fromEntries(
    fieldNames.map((name, i) => [name, env.f[i]]),
  );
  const fields = fieldValues as Fields | FieldsV1;
  const { root: computedRoot } = await commit(fields, env.x);
  const merkleOk = computedRoot === env.r;
  nodes.push({
    id: 'merkle',
    label: 'Salted Merkle Tree',
    status: merkleOk ? 'PASS' : 'FAIL',
    hashPreview: computedRoot.slice(0, 14) + '…',
    detail: merkleOk
      ? `All ${fieldNames.length} salted field commitments match the signed Merkle root.`
      : 'Field values or salts do not hash to the envelope Merkle root.',
    evidence: { expected: env.r, actual: computedRoot },
  });
  if (!merkleOk) broken = true;

  // Nodes 1–4: Sequential 4-Role Ed25519 Custody Chain
  let prev: string | null = null;
  for (const [i, role] of ROLES.entries()) {
    const step = env.s[i];
    const label = roleLabel(role);
    if (broken || !step) {
      nodes.push({
        id: role,
        label,
        status: broken ? 'SKIPPED' : 'FAIL',
        hashPreview: '—',
        detail: broken ? 'Halted due to upstream cryptographic fracture.' : 'Missing signature.',
      });
      broken = true;
      continue;
    }
    const [signerId, keyId, signedAt, signature] = step;
    const k = keys.find(x => x.keyId === keyId);
    let reason = '';
    if (!k || k.userId !== signerId || k.role !== role) {
      reason = `Untrusted ${label.toLowerCase()} key (${keyId})`;
    } else if (signedAt < k.createdAt || (k.retiredAt && signedAt > k.retiredAt)) {
      reason = `${label.toLowerCase()} key was retired/inactive at ${signedAt}`;
    } else {
      const payload = stepPayload(env.d, env.r, { role, signerId, keyId, signedAt }, prev, env.cv);
      if (!(await verifyBytes(payload, signature, k.publicKey))) {
        reason = `Ed25519 signature invalid or prevSignature link broken`;
      }
    }
    const ok = !reason;
    nodes.push({
      id: role,
      label,
      status: ok ? 'PASS' : 'FAIL',
      hashPreview: signature.slice(0, 14) + '…',
      detail: ok ? `Signed with key ${keyId} chaining prior custody.` : reason,
      evidence: { keyId, signedAt, actual: signature.slice(0, 24) + '…' },
    });
    if (!ok) broken = true;
    prev = signature;
  }

  // Node 5: External Anchor & Revocation Gate
  const isRevoked = revoked.includes(env.d);
  if (broken) {
    nodes.push({
      id: 'anchor', label: 'Trust & Anchor', status: 'SKIPPED',
      hashPreview: '—', detail: 'Skipped because signature custody failed.',
    });
  } else if (isRevoked) {
    broken = true;
    nodes.push({
      id: 'anchor', label: 'Revocation Gate', status: 'FAIL',
      hashPreview: env.d.slice(0, 14) + '…',
      detail: 'Certificate ID is present in the signed revocation list.',
    });
  } else {
    nodes.push({
      id: 'anchor',
      label: anchorInfo ? `Anchor (${anchorInfo.anchorType})` : 'Trust Registry',
      status: anchorInfo ? (anchorInfo.confirmed ? 'PASS' : 'FAIL') : 'PASS',
      hashPreview: anchorInfo?.ref.slice(0, 14) ?? 'Offline OK',
      detail: anchorInfo
        ? (anchorInfo.confirmed ? 'Batch Merkle root confirmed on ledger.' : 'Anchor proof mismatch.')
        : 'All 4 keys verified against signed TrustBundle; not revoked.',
    });
  }

  // Node 6: Physical Paper Ink & Structural Diff
  if (!paper) {
    nodes.push({
      id: 'paper', label: 'Physical Paper Ink', status: broken ? 'SKIPPED' : 'PENDING',
      hashPreview: 'Awaiting scan', detail: 'Capture the printed A4 page to compare ink vs. QR.',
    });
  } else if (broken) {
    nodes.push({
      id: 'paper', label: 'Physical Paper Ink', status: 'SKIPPED',
      hashPreview: '—', detail: 'Skipped due to upstream cryptographic failure.',
    });
  } else {
    const mismatched = fieldNames.filter(f => paper.statuses[f] === 'MISMATCH');
    const stampTamper = (paper.whitespaceAnomalyScore ?? 0) > 25;
    const paperOk = mismatched.length === 0 && !stampTamper;
    nodes.push({
      id: 'paper',
      label: 'Physical Paper Ink',
      status: paperOk ? 'PASS' : 'FAIL',
      hashPreview: paperOk ? '100% Ink Match' : `${mismatched.length} Field(s) Altered`,
      detail: paperOk
        ? 'Printed text and blank template zones match the signed digital record.'
        : stampTamper
          ? `Unauthorized stamp/photo detected in whitespace (score ${paper.whitespaceAnomalyScore}%).`
          : `Printed text contradicts signed QR on: ${mismatched.join(', ')}.`,
      evidence: mismatched[0]
        ? {
            expected: fieldValues[mismatched[0]],
            actual: paper.ocrValues[mismatched[0]] ?? '',
          }
        : undefined,
    });
  }

  const fracturedAt = nodes.find(n => n.status === 'FAIL')?.id ?? null;
  return { nodes, fracturedAt };
}