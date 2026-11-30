import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FIELD_NAMES, LABELS } from '@credence/shared';
import { RevokeButton } from '../components/RevokeButton';
import { TrustPanel } from '../components/TrustPanel';
import { downloadPdf, get, post, session, type Doc } from '../api';
import { Shell } from '../components/Shell';

const ACTION: Record<string, [status: string, action: string]> = {
  drafter: ['DRAFT', 'submit'],
  reviewer: ['IN_REVIEW', 'review'],
  approver: ['IN_APPROVAL', 'approve'],
  issuer: ['READY_TO_ISSUE', 'issue'],
};

export function DocumentPage() {
  const { id } = useParams();
  const role = session.role();
  const [doc, setDoc] = useState<Doc>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      get<Doc>(`/documents/${id}`)
        .then(setDoc)
        .catch((e) => setError(e.message)),
    [id],
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (err) {
      setError((err as Error).message);
    }
    await load();
    setBusy(false);
  }

  if (!doc) {
    return (
      <Shell>
        <p className="lede">{error || 'Loading…'}</p>
      </Shell>
    );
  }

  const [status, action] = ACTION[role] ?? [];
  const myTurn = doc.status === status;

  return (
    <Shell>
      <Link className="back" to="/dashboard">
        Back to desk
      </Link>
      <p className="kicker">{doc.status}</p>
      <h1>{doc.fields.certificateNo}</h1>
      <dl className="fields">
        {FIELD_NAMES.map((n) => (
          <div key={n}>
            <dt>{LABELS[n]}</dt>
            <dd>{doc.fields[n]}</dd>
          </div>
        ))}
      </dl>
      <h2>Signature history</h2>
      <ol className="history">
        {doc.signatures?.map((s) => (
          <li key={s.id}>
            {s.role} · {new Date(s.signedAt).toLocaleString()} · key {s.keyId}
            {s.voidedAt && <span className="void"> · voided</span>}
          </li>
        ))}
      </ol>
      <div className="actions">
        {myTurn && (
          <button className="solid" disabled={busy} onClick={() => run(() => post(`/documents/${id}/${action}`))}>
            {action}
          </button>
        )}
        {myTurn && role !== 'drafter' && (
          <button disabled={busy} onClick={() => run(() => post(`/documents/${id}/reject`))}>
            Reject
          </button>
        )}
        {doc.status === 'ISSUED' && (
          <button disabled={busy} onClick={() => run(() => downloadPdf(doc.id))}>
            Download PDF
          </button>
        )}
        {doc.status === 'ISSUED' && role === 'issuer' && <RevokeButton id={doc.id} />}
      </div>
      {error && <p className="error">{error}</p>}
      {doc.status === 'ISSUED' && <TrustPanel id={doc.id} />}
    </Shell>
  );
}
