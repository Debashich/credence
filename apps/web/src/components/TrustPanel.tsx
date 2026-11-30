import { useState } from 'react';
import { get } from '../api';

interface Proof {
  anchorType: 'log' | 'besu';
  issued: string;
  revoked: string | null;
  timestamps: { role: string; status: string }[];
}

const NOTE = {
  log: 'Anchor: a signed log run by the same organisation.',
  besu: 'Anchor: a four-node demo chain on one machine. This is not independent trust.',
};

export function TrustPanel({ id }: { id: string }) {
  const [proof, setProof] = useState<Proof>();
  const [error, setError] = useState('');
  const load = () => {
    setError('');
    void get<Proof>(`/proof/${id}`).then(setProof).catch(err => setError(err.message));
  };

  return (
    <section>
      <h2>Trust status</h2>
      <button onClick={load}>Check now</button>
      {error && <p className="error">{error}</p>}
      {proof && <>
        <p>{NOTE[proof.anchorType]}</p>
        <p>Issue record: {proof.issued}</p>
        {proof.revoked && <p>Revocation record: {proof.revoked}</p>}
        <ul>{proof.timestamps.map(timestamp => (
          <li key={timestamp.role}>{timestamp.role}: {timestamp.status}</li>
        ))}</ul>
      </>}
    </section>
  );
}