import {
  FIELD_NAMES,
  type Envelope,
  type FieldName,
  type FieldStatus,
  type PaperCheck,
  type TrustedKey,
} from '@credence/shared';

export type AttackPresetId =
  | 'genuine'
  | 'tamper_field'
  | 'forge_sig'
  | 'retired_key'
  | 'revoked_cert'
  | 'altered_ink'
  | 'whitespace_stamp';

export interface AdversaryScenario {
  id: AttackPresetId;
  label: string;
  env: Envelope;
  keys: TrustedKey[];
  revoked: string[];
  paper: PaperCheck;
}

function buildBaselinePaper(env: Envelope): PaperCheck {
  const statuses = Object.fromEntries(
    FIELD_NAMES.map(f => [f, 'MATCH' as FieldStatus]),
  ) as Record<FieldName, FieldStatus>;

  const ocrValues = Object.fromEntries(
    FIELD_NAMES.map((f, i) => [f, env.f[i] ?? '']),
  ) as Record<FieldName, string>;

  return { statuses, ocrValues, whitespaceAnomalyScore: 1.4 };
}

export function createScenario(
  id: AttackPresetId,
  baseEnv: Envelope,
  baseKeys: TrustedKey[],
  baseRevoked: string[],
): AdversaryScenario {
  const env: Envelope = structuredClone(baseEnv);
  const keys: TrustedKey[] = structuredClone(baseKeys);
  const revoked = [...baseRevoked];
  const paper = buildBaselinePaper(baseEnv);

  switch (id) {
    case 'genuine':
      return { id, label: 'Unmodified Authentic Certificate', env, keys, revoked, paper };

    case 'tamper_field': {
      // Mutates a signed field inside the QR without updating salts/root -> fractures Stage 1 (Merkle Tree)
      env.f[1] = `${env.f[1]} (Altered)`;
      return {
        id,
        label: 'Attack 1: Tamper Salted Field in QR',
        env,
        keys,
        revoked,
        paper,
      };
    }

    case 'forge_sig': {
      // Corrupts Reviewer Ed25519 signature -> fractures Stage 3 (Reviewer) & halts Approver/Issuer
      const [signerId, keyId, signedAt, sig] = env.s[1];
      const flipped = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
      env.s[1] = [signerId, keyId, signedAt, flipped];
      return {
        id,
        label: 'Attack 2: Forge Reviewer Ed25519 Signature',
        env,
        keys,
        revoked,
        paper,
      };
    }

    case 'retired_key': {
      // Marks Approver's signing key as retired before signedAt -> fractures Stage 4 (Approver)
      const approverKeyId = env.s[2][1];
      const targetKey = keys.find(k => k.keyId === approverKeyId);
      if (targetKey) {
        targetKey.retiredAt = '2020-01-01T00:00:00.000Z';
      }
      return {
        id,
        label: 'Attack 3: Inject Retired Approver Key',
        env,
        keys,
        revoked,
        paper,
      };
    }

    case 'revoked_cert': {
      // Adds document ID to signed revocation registry -> fractures Stage 6 (Revocation Gate)
      if (!revoked.includes(env.d)) revoked.push(env.d);
      return {
        id,
        label: 'Attack 4: Revoke Certificate Post-Issuance',
        env,
        keys,
        revoked,
        paper,
      };
    }

    case 'altered_ink': {
      // Valid QR + valid signatures, but printed paper OCR reads a modified name/grade -> fractures Stage 7 (Paper)
      paper.statuses.holderName = 'MISMATCH';
      paper.ocrValues.holderName = 'RITA DAS [DOCTORED INK]';
      return {
        id,
        label: 'Attack 5: Valid QR on Altered Paper Printout',
        env,
        keys,
        revoked,
        paper,
      };
    }

    case 'whitespace_stamp': {
      // Valid text fields, but >25% unauthorized ink density in blank A4 margins -> fractures Stage 7 (Paper)
      paper.whitespaceAnomalyScore = 38.6;
      return {
        id,
        label: 'Attack 6: Unauthorized Stamp / Photo (>25% Ink)',
        env,
        keys,
        revoked,
        paper,
      };
    }
  }
}

const PRESETS: { id: AttackPresetId; title: string; danger?: boolean }[] = [
  { id: 'genuine', title: 'Reset Baseline (Valid)' },
  { id: 'tamper_field', title: '1. Tamper Salted Field', danger: true },
  { id: 'forge_sig', title: '2. Forge Ed25519 Signature', danger: true },
  { id: 'retired_key', title: '3. Inject Retired Key', danger: true },
  { id: 'revoked_cert', title: '4. Revoke Cert ID', danger: true },
  { id: 'altered_ink', title: '5. Doctored Paper Ink', danger: true },
  { id: 'whitespace_stamp', title: '6. Whitespace Stamp (>25%)', danger: true },
];

export function AdversaryDrawer({
  activePreset,
  onSelectPreset,
}: {
  activePreset: AttackPresetId;
  onSelectPreset: (id: AttackPresetId) => void;
}) {
  return (
    <section className="adversary-bar" aria-label="Adversary Simulation Controls">
      <div className="adversary-header">
        <h2>Adversary Vector Simulator · Mutate Track B Live</h2>
      </div>
      <div className="adversary-presets">
        {PRESETS.map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => onSelectPreset(p.id)}
            className={`glass-btn ${p.danger ? 'danger' : 'primary'} ${
              activePreset === p.id ? 'active-attack' : ''
            }`}
          >
            {p.title}
          </button>
        ))}
      </div>
    </section>
  );
}