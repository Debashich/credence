import { useState } from 'react';
import { get } from '../api';

interface Proof {
  anchorType: 'log' | 'besu';
  issued: string;
  revoked: string | null;
  timestamps: { role: string; status: string }[];
}

const NOTE: Record<Proof['anchorType'], string> = {
  log: 'Anchor: a signed log run by the same organisation.',
  besu: 'Anchor: a four-node demo chain on one machine. This is not independent trust.',
};

export function TrustPanel({ id }: { id: string }) {
  const [proof, setProof] = useState<Proof>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      setProof(await get<Proof>(`/proof/${id}`));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="trust-panel">
      <div className="trust-panel-head">
        <h3>Trust & anchor status</h3>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void load()}>
          {busy ? 'Checking…' : proof ? 'Refresh status' : 'Check now'}
        </button>
      </div>

      {error && (
        <p className="verify-error" role="alert">
          {error}
        </p>
      )}

      {proof && (
        <div className="trust-records">
          <p className="trust-note">{NOTE[proof.anchorType]}</p>
          <dl className="signed-fields">
            <div>
              <dt>Issue record</dt>
              <dd>{proof.issued}</dd>
            </div>
            {proof.revoked && (
              <div>
                <dt>Revocation record</dt>
                <dd>{proof.revoked}</dd>
              </div>
            )}
          </dl>
          <ul className="trust-ts-list">
            {proof.timestamps.map((timestamp) => (
              <li key={timestamp.role}>
                <span className="sig-role">{timestamp.role}</span>
                <span>{timestamp.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
