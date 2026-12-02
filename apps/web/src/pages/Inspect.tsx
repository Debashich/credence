import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildEnvelope,
  commit,
  evaluateLineage,
  ROLES,
  stepPayload,
  verifyEnvelope,
  type Envelope,
  type Fields,
  type LineageNode,
  type StepSignature,
  type TrustedKey,
} from '@credence/shared';
import { loadTrust } from '../trust';
import { QrScanner } from '../components/QrScanner';
import { CustodyChain } from '../components/CustodyChain';
import {
  AdversaryDrawer,
  createScenario,
  type AttackPresetId,
} from '../components/AdversaryDrawer';
import '../inspect.css';

// Generates a genuine 4-role Ed25519 signed envelope in-browser using Web Crypto
// so judges can run the forensic comparator immediately without backend setup.
async function buildInBrowserDemoBundle(): Promise<{
  env: Envelope;
  keys: TrustedKey[];
  revoked: string[];
}> {
  const fields: Fields = {
    certificateNo: 'SIT-2026-CS-041',
    holderName: 'Rina Das',
    guardianName: 'Amal Das',
    address: 'Siliguri, West Bengal',
    issueDate: '2026-11-28',
    kind: 'domicile',
    particular: 'Siliguri',
  };
  const docId = '8f3e9c12-4b7a-4d2e-91a0-55c8e2b71094';
  const { commitments, root } = await commit(fields);

  const keys: TrustedKey[] = [];
  const sigs: StepSignature[] = [];
  const enc = new TextEncoder();

  for (const [i, role] of ROLES.entries()) {
    const kp = (await crypto.subtle.generateKey(
      { name: 'Ed25519' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;

    const spkiBuf = new Uint8Array(await crypto.subtle.exportKey('spki', kp.publicKey));
    const publicKey = btoa(String.fromCharCode(...spkiBuf));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', spkiBuf));
    const keyId = Array.from(digest.slice(0, 8))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    keys.push({
      keyId,
      userId: `officer-${role}`,
      role,
      publicKey,
      createdAt: '2026-01-01T00:00:00.000Z',
      retiredAt: null,
    });

    const signedAt = `2026-11-28T10:0${i}:00.000Z`;
    const meta = { role, signerId: `officer-${role}`, keyId, signedAt };
    const payload = stepPayload(docId, root, meta, sigs.at(-1)?.signature ?? null);

    // Deterministic canonical serialization matches packages/shared/src/canonical.ts
    const { canonical } = await import('@credence/shared');
    const rawSig = new Uint8Array(
      await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, enc.encode(canonical(payload))),
    );
    const signature = btoa(String.fromCharCode(...rawSig))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    sigs.push({ ...meta, signature });
  }

  const env = JSON.parse(
    buildEnvelope(
      docId,
      fields,
      commitments.map(c => c.salt),
      root,
      sigs,
    ),
  ) as Envelope;

  return { env, keys, revoked: [] };
}

export function Inspect() {
  const [baseEnv, setBaseEnv] = useState<Envelope | null>(null);
  const [baseKeys, setBaseKeys] = useState<TrustedKey[]>([]);
  const [baseRevoked, setBaseRevoked] = useState<string[]>([]);
  const [sourceTag, setSourceTag] = useState('Web Crypto Demo Envelope');

  const [activePreset, setActivePreset] = useState<AttackPresetId>('tamper_field');
  const [adversaryNodes, setAdversaryNodes] = useState<LineageNode[]>([]);
  const [runId, setRunId] = useState(0);
  const [attackLabel, setAttackLabel] = useState('Attack 1: Tamper Salted Field in QR');

  const [selected, setSelected] = useState<LineageNode | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [error, setError] = useState('');

  const loadDemo = useCallback(async () => {
    setError('');
    const demo = await buildInBrowserDemoBundle();
    setBaseEnv(demo.env);
    setBaseKeys(demo.keys);
    setBaseRevoked(demo.revoked);
    setSourceTag('Live Ed25519 Demo Bundle');
  }, []);

  useEffect(() => {
    void loadDemo();
  }, [loadDemo]);

  // Rebuild the chain whenever the source bundle or attack preset changes
  useEffect(() => {
    if (!baseEnv) return;
    let cancelled = false;

    (async () => {
      const attackScenario = createScenario(activePreset, baseEnv, baseKeys, baseRevoked);
      const result = await evaluateLineage(
        attackScenario.env,
        attackScenario.keys,
        attackScenario.revoked,
        { confirmed: true, ref: '0x9a4f…besu', anchorType: 'besu' },
        attackScenario.paper,
      );

      if (cancelled) return;
      setRunId(r => r + 1);
      setAdversaryNodes(result.nodes);
      setAttackLabel(attackScenario.label);

      // Auto-focus the fractured node in the evidence drawer when a fracture occurs
      const brokenNode = result.nodes.find(n => n.status === 'FAIL');
      if (brokenNode) {
        setSelected(brokenNode);
      } else if (result.nodes[0]) {
        setSelected(result.nodes[0]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [baseEnv, baseKeys, baseRevoked, activePreset]);

  async function handleQrScan(qrText: string) {
    setError('');
    try {
      const trust = await loadTrust();
      const check = await verifyEnvelope(qrText, trust.keys);
      if (!check.ok) {
        setError(`Scanned QR is already invalid: ${check.reason}`);
        return;
      }
      setBaseEnv(check.env);
      setBaseKeys(trust.keys);
      setBaseRevoked(trust.revoked);
      setActivePreset('genuine');
      setSourceTag(`Scanned QR · ${check.env.f[0]}`);
      setShowScanner(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="inspect-shell">
      <header className="inspect-topbar">
        <div className="inspect-title-group">
          <Link to="/verify" className="glass-btn">
            ← Verifier
          </Link>
          <h1>Cryptographic Custody Lineage &amp; Fracture Inspector</h1>
          <span className="inspect-pill">{sourceTag}</span>
        </div>

        <div className="inspect-controls">
          <button
            type="button"
            className="glass-btn"
            onClick={() => setShowScanner(s => !s)}
          >
            {showScanner ? 'Close QR Loader' : 'Load Real QR'}
          </button>
          <button type="button" className="glass-btn primary" onClick={() => void loadDemo()}>
            Regenerate Fresh Keypair Demo
          </button>
        </div>
      </header>

      {showScanner && (
        <div className="adversary-bar">
          <QrScanner onRead={handleQrScan} />
        </div>
      )}

      {error && (
        <div className="adversary-bar">
          <p className="error" style={{ margin: 0 }}>
            {error}
          </p>
        </div>
      )}

      <AdversaryDrawer activePreset={activePreset} onSelectPreset={setActivePreset} />

      <div className="inspect-workspace">
        <CustodyChain
          nodes={adversaryNodes}
          runId={runId}
          selectedNodeId={selected?.id ?? null}
          onSelectNode={setSelected}
          autoFitOnChange
        />

        <aside className="evidence-drawer" aria-label="Node Cryptographic Evidence">
          <h2>Forensic Node Evidence</h2>
          {selected ? (
            <div className="evidence-card">
              <div className="rf-node-top">
                <span className="rf-node-step">
                  {attackLabel}
                </span>
                <span className={`rf-status-badge ${selected.status.toLowerCase()}`}>
                  {selected.status}
                </span>
              </div>
              <h3 className="rf-node-title" style={{ marginTop: '0.35rem' }}>
                {selected.label}
              </h3>
              <p className="rf-node-detail" style={{ WebkitLineClamp: 'unset' }}>
                {selected.detail}
              </p>

              <dl className="evidence-kv">
                <div>
                  <dt>Digest / Proof Preview</dt>
                  <dd>{selected.hashPreview}</dd>
                </div>

                {selected.evidence?.keyId && (
                  <div>
                    <dt>Signer Key ID</dt>
                    <dd>{selected.evidence.keyId}</dd>
                  </div>
                )}

                {selected.evidence?.signedAt && (
                  <div>
                    <dt>Attested Timestamp</dt>
                    <dd>{selected.evidence.signedAt}</dd>
                  </div>
                )}

                {selected.evidence?.expected && (
                  <div>
                    <dt>Signed Cryptographic Truth</dt>
                    <dd className="expected">{selected.evidence.expected}</dd>
                  </div>
                )}

                {selected.evidence?.actual && (
                  <div>
                    <dt>Observed / Computed Value</dt>
                    <dd
                      className={selected.status === 'FAIL' ? 'actual-bad' : undefined}
                    >
                      {selected.evidence.actual}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          ) : (
            <p className="rf-node-detail">Click any block in the chain to inspect its cryptographic proof.</p>
          )}
        </aside>
      </div>
    </div>
  );
}