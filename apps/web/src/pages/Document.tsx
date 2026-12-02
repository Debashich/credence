import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  FIELD_NAMES,
  FIELD_NAMES_V1,
  KIND_LABEL,
  LABELS,
  particularLabel,
  roleLabel,
} from '@credence/shared';
import { RevokeButton } from '../components/RevokeButton';
import { TrustPanel } from '../components/TrustPanel';
import { downloadPdf, get, post, useSession, type Doc } from '../api';
import { Arrow, Shell } from '../components/Shell';
import { CornerMesh, type Block } from '../components/MeshPrimitives';
import '../desk.css';

const ACTION: Record<string, [status: string, action: string, label: string]> = {
  drafter: ['DRAFT', 'submit', 'Submit for review'],
  reviewer: ['IN_REVIEW', 'review', 'Approve review'],
  approver: ['IN_APPROVAL', 'approve', 'Approve for issuance'],
  issuer: ['READY_TO_ISSUE', 'issue', 'Issue signed PDF'],
};

const STAGES = ['DRAFT', 'IN_REVIEW', 'IN_APPROVAL', 'READY_TO_ISSUE', 'ISSUED'] as const;

const LEFT_BLOCKS: Block[] = [
  [0, 0, 62, 70, '#4d82f2', 0.85],
  [62, 0, 74, 52, '#2456d6', 0.9],
  [0, 70, 46, 46, '#8eb6ff', 0.56],
  [22, 166, 36, 32, '#c4b0ea', 0.5],
  [16, 684, 46, 38, '#8eb6ff', 0.44],
  [78, 740, 44, 34, '#d5e4ff', 0.52],
];

const RIGHT_BLOCKS: Block[] = [
  [1352, 16, 68, 56, '#6d5bd0', 0.78],
  [1288, 44, 52, 40, '#c4b0ea', 0.56],
  [1366, 98, 44, 38, '#8eb6ff', 0.46],
  [1340, 654, 52, 46, '#c45a8a', 0.64],
  [1382, 706, 58, 92, '#d4533c', 0.88],
  [1294, 742, 76, 52, '#e07a62', 0.72],
];

const LEFT_CHAIN: Block[] = [LEFT_BLOCKS[2], LEFT_BLOCKS[3], LEFT_BLOCKS[4], LEFT_BLOCKS[5]];
const RIGHT_CHAIN: Block[] = [RIGHT_BLOCKS[1], RIGHT_BLOCKS[2], RIGHT_BLOCKS[3], RIGHT_BLOCKS[5]];

export function DocumentPage() {
  const { id } = useParams();
  const { role, token } = useSession();
  const [doc, setDoc] = useState<Doc>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      get<Doc>(`/documents/${id}`)
        .then(setDoc)
        .catch((e) => setError(e.message)),
    [id, role, token],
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
      <Shell full>
        <section className="desk-stage">
          <CornerMesh
            className="desk-mesh"
            groups={[LEFT_BLOCKS, RIGHT_BLOCKS]}
            chains={[LEFT_CHAIN, RIGHT_CHAIN]}
          />
          <div className="desk-container">
            <Link className="doc-back" to="/dashboard">
              Back to desk
            </Link>
            <p className={error ? 'verify-error' : 'desk-empty'}>{error || 'Loading certificate…'}</p>
          </div>
        </section>
      </Shell>
    );
  }

  const [expectedStatus, action, actionLabel] = ACTION[role] ?? [];
  const myTurn = doc.status === expectedStatus;
  const stageIdx = STAGES.indexOf(doc.status as (typeof STAGES)[number]);

  return (
    <Shell full>
      <section className="desk-stage">
        <CornerMesh
          className="desk-mesh"
          groups={[LEFT_BLOCKS, RIGHT_BLOCKS]}
          chains={[LEFT_CHAIN, RIGHT_CHAIN]}
        />
        <div className="desk-container">
          <Link className="doc-back" to="/dashboard">
            ← Back to desk
          </Link>

          <header className="desk-header">
            <div>
              <p className="kicker">
                {doc.fields.kind === 'income' || doc.fields.kind === 'domicile'
                  ? KIND_LABEL[doc.fields.kind]
                  : 'Certificate record'}{' '}
                · {roleLabel(role)}
              </p>
              <div className="doc-title-row">
                <h1>{doc.fields.certificateNo}</h1>
                <span className="status-badge" data-status={doc.status}>
                  {doc.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="desk-sub">
                Holder: <strong>{doc.fields.holderName}</strong> · Created{' '}
                {new Date(doc.createdAt).toLocaleString()}
              </p>
            </div>
          </header>

          <div className="lifecycle-track" aria-label="Certificate lifecycle stages">
            {STAGES.map((stage, idx) => {
              const cls =
                idx < stageIdx || (doc.status === 'ISSUED' && stage === 'ISSUED')
                  ? 'done'
                  : idx === stageIdx
                    ? 'current'
                    : '';
              return (
                <div
                  key={stage}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <span className={`lifecycle-step ${cls}`}>{stage.replace(/_/g, ' ')}</span>
                  {idx < STAGES.length - 1 && (
                    <span className="role-chip-link" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>

          {(myTurn || doc.status === 'ISSUED') && (
            <div className="doc-actions-card">
              <div className="doc-actions-copy">
                {myTurn ? (
                  <>
                    <strong>Your turn ({roleLabel(role)}):</strong> Sign this transition with your Ed25519
                    key{role !== 'drafter' ? ', or reject back to draft' : ''}.
                  </>
                ) : (
                  <>
                    <strong>Certificate issued:</strong> Download the signed A4 PDF or check
                    anchor &amp; timestamp proofs below.
                  </>
                )}
              </div>

              <div className="actions">
                {myTurn && (
                  <button
                    type="button"
                    className="btn solid"
                    disabled={busy}
                    onClick={() => run(() => post(`/documents/${id}/${action}`))}
                  >
                    {busy ? 'Signing…' : actionLabel} <Arrow />
                  </button>
                )}
                {myTurn && role !== 'drafter' && (
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={busy}
                    onClick={() => run(() => post(`/documents/${id}/reject`))}
                  >
                    Reject to draft
                  </button>
                )}
                {doc.status === 'ISSUED' && (
                  <>
                    <button
                      type="button"
                      className="btn solid"
                      disabled={busy}
                      onClick={() => run(() => downloadPdf(doc.id))}
                    >
                      Download PDF <Arrow />
                    </button>
                    <Link className="btn ghost" to="/verify">
                      Verify PDF
                    </Link>
                  </>
                )}
                {doc.status === 'ISSUED' && role === 'issuer' && (
                  <RevokeButton id={doc.id} onRevoked={() => void load()} />
                )}
              </div>
            </div>
          )}

          {error && (
            <p className="verify-error" role="alert" style={{ marginBottom: '1.25rem' }}>
              {error}
            </p>
          )}

          <div className="doc-detail-grid">
            <section className="desk-card">
              <div className="desk-card-head">
                <h2>Certificate fields</h2>
                <span className="desk-tag">Committed Data</span>
              </div>
              <dl className="signed-fields">
                {(doc.fields.kind ? FIELD_NAMES : FIELD_NAMES_V1).map((n) => (
                  <div key={n}>
                    <dt>{n === 'particular' ? particularLabel(doc.fields.kind) : LABELS[n]}</dt>
                    <dd>
                      {n === 'kind' && (doc.fields.kind === 'income' || doc.fields.kind === 'domicile')
                        ? KIND_LABEL[doc.fields.kind]
                        : doc.fields[n]}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt>Document ID</dt>
                  <dd style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.82rem' }}>
                    {doc.id}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="desk-card secondary">
              <div className="desk-card-head">
                <h2>Signature history</h2>
                <span className="desk-tag">{doc.signatures?.length ?? 0} entries</span>
              </div>
              {doc.signatures?.length ? (
                <ol className="sig-timeline">
                  {doc.signatures.map((s) => (
                    <li
                      key={s.id}
                      className={`sig-item ${s.voidedAt ? 'voided' : ''}`}
                      data-role={s.role}
                    >
                      <div className="sig-item-top">
                        <span className="sig-role">{roleLabel(s.role)}</span>
                        {s.voidedAt && <span className="check-badge bad">Voided</span>}
                      </div>
                      <span className="sig-meta">
                        Signed {new Date(s.signedAt).toLocaleString()}
                      </span>
                      <span className="sig-meta">Key ID: {s.keyId}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="desk-empty">
                  No signatures recorded yet. Waiting for the user to submit.
                </p>
              )}

              {doc.status === 'ISSUED' && <TrustPanel id={doc.id} />}
            </section>
          </div>
        </div>
      </section>
    </Shell>
  );
}
