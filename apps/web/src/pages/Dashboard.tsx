import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CERTIFICATE_VERSION,
  KIND_LABEL,
  LABELS,
  particularLabel,
  roleLabel,
  type CertificateKind,
  type FieldName,
} from '@credence/shared';
import { get, post, useSession, type Doc } from '../api';
import { Arrow, Shell } from '../components/Shell';
import { CornerMesh, type Block } from '../components/MeshPrimitives';
import '../desk.css';

const TURN: Record<string, string> = {
  drafter: 'DRAFT',
  reviewer: 'IN_REVIEW',
  approver: 'IN_APPROVAL',
  issuer: 'READY_TO_ISSUE',
};

const ROLE_SUMMARY: Record<string, string> = {
  drafter: 'Draft new certificates and submit them into the four-signature review chain.',
  reviewer: 'Verify submitted certificate drafts and advance them for approval, or return to draft.',
  approver: 'Approve reviewed certificates for final issuance, or return them to draft.',
  issuer: 'Issue final signed PDFs with embedded QR codes, inspect proofs, or revoke issued records.',
};

const ROLES = [
  { key: 'drafter', label: 'User', color: '#3d78f0' },
  { key: 'reviewer', label: 'Reviewer', color: '#8eb4ff' },
  { key: 'approver', label: 'Approver', color: '#e07a62' },
  { key: 'issuer', label: 'Issuer', color: '#6d5bd0' },
];

const FORM_FIELDS: FieldName[] = [
  'certificateNo',
  'holderName',
  'guardianName',
  'address',
  'particular',
  'issueDate',
];

const PLACEHOLDERS: Record<CertificateKind, Partial<Record<FieldName, string>>> = {
  income: {
    certificateNo: 'INC-2026-0001',
    holderName: 'Holder full name (Bengali or English)',
    guardianName: 'Father / guardian full name',
    address: 'Village, post office, police station, district, PIN',
    particular: '7000',
    issueDate: 'YYYY-MM-DD',
  },
  domicile: {
    certificateNo: 'DOM-2026-0001',
    holderName: 'Holder full name (Bengali or English)',
    guardianName: 'Father / guardian full name',
    address: 'Village, post office, police station, PIN',
    particular: 'Purba Medinipur',
    issueDate: 'YYYY-MM-DD',
  },
};

const MAX_LENGTHS: Partial<Record<FieldName, number>> = {
  certificateNo: 30,
  holderName: 60,
  guardianName: 60,
  address: 120,
  particular: 40,
};

const LEFT_BLOCKS: Block[] = [
  [0, 0, 62, 70, '#4d82f2', 0.85],
  [62, 0, 74, 52, '#2456d6', 0.9],
  [0, 70, 46, 46, '#8eb6ff', 0.56],
  [22, 166, 36, 32, '#c4b0ea', 0.5],
  [16, 684, 46, 38, '#8eb6ff', 0.44],
  [78, 740, 44, 34, '#d5e4ff', 0.52],
];

const RIGHT_BLOCKS: Block[] = [
  [1352, 16, 68, 56, '#2456d6', 0.78],
  [1288, 44, 52, 40, '#8eb6ff', 0.52],
  [1366, 98, 44, 38, '#c4b0ea', 0.46],
  [1340, 654, 52, 46, '#c45a8a', 0.62],
  [1382, 706, 58, 92, '#d4533c', 0.86],
  [1294, 742, 76, 52, '#e07a62', 0.7],
];

const LEFT_CHAIN: Block[] = [LEFT_BLOCKS[2], LEFT_BLOCKS[3], LEFT_BLOCKS[4], LEFT_BLOCKS[5]];
const RIGHT_CHAIN: Block[] = [RIGHT_BLOCKS[1], RIGHT_BLOCKS[2], RIGHT_BLOCKS[3], RIGHT_BLOCKS[5]];

export function Dashboard() {
  const nav = useNavigate();
  const { role, token } = useSession();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [kind, setKind] = useState<CertificateKind>('income');

  useEffect(() => {
    setError('');
    get<Doc[]>('/documents').then(setDocs).catch((e) => setError(e.message));
  }, [role, token]);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const d = await post<Doc>('/documents', body);
      nav(`/doc/${d.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const yourTurn = docs.filter((d) => d.status === TURN[role]);
  const others = docs.filter((d) => {
    if (d.status === TURN[role]) return false;
    if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      d.fields.certificateNo?.toLowerCase().includes(q) ||
      d.fields.holderName?.toLowerCase().includes(q)
    );
  });
  const issuedCount = docs.filter((d) => d.status === 'ISSUED').length;

  const renderList = (items: Doc[], emptyMessage: string) =>
    items.length ? (
      <ul className="doc-list">
        {items.map((d) => (
          <li key={d.id} className="doc-row">
            <div className="doc-row-main">
              <Link className="doc-row-title" to={`/doc/${d.id}`}>
                {d.fields.certificateNo}
              </Link>
              <div className="doc-row-meta">
                {d.fields.holderName}
                {d.fields.kind === 'income' || d.fields.kind === 'domicile'
                  ? ` · ${KIND_LABEL[d.fields.kind]}`
                  : ''}{' '}
                · {new Date(d.createdAt).toLocaleDateString()}
              </div>
            </div>
            <div className="doc-row-side">
              <span className="status-badge" data-status={d.status}>
                {d.status.replace(/_/g, ' ')}
              </span>
              <Link className="btn ghost" to={`/doc/${d.id}`}>
                Open <Arrow />
              </Link>
            </div>
          </li>
        ))}
      </ul>
    ) : (
      <p className="desk-empty">{emptyMessage}</p>
    );

  const queues = (
    <div className="desk-stack">
      <section className="desk-card">
        <div className="desk-card-head">
          <h2>Your turn</h2>
          <span className="desk-tag">
            {TURN[role] ? `Stage: ${TURN[role].replace(/_/g, ' ')}` : 'Action queue'}
          </span>
        </div>
        {renderList(yourTurn, 'No certificates are waiting for your role right now.')}
      </section>

      <section className="desk-card secondary">
        <div className="desk-card-head">
          <h2>All other certificates</h2>
          <span className="desk-tag">{others.length} shown</span>
        </div>
        <div className="desk-filter-bar">
          <input
            className="desk-search"
            type="search"
            placeholder="Filter by certificate no. or holder name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="desk-select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All statuses</option>
            <option value="DRAFT">DRAFT</option>
            <option value="IN_REVIEW">IN REVIEW</option>
            <option value="IN_APPROVAL">IN APPROVAL</option>
            <option value="READY_TO_ISSUE">READY TO ISSUE</option>
            <option value="ISSUED">ISSUED</option>
          </select>
        </div>
        {renderList(others, 'No matching certificates in other stages.')}
      </section>
    </div>
  );

  return (
    <Shell full>
      <section className="desk-stage">
        <CornerMesh
          className="desk-mesh"
          groups={[LEFT_BLOCKS, RIGHT_BLOCKS]}
          chains={[LEFT_CHAIN, RIGHT_CHAIN]}
        />
        <div className="desk-container">
          <header className="desk-header">
            <div>
              <p className="kicker">{roleLabel(role)} desk</p>
              <h1>Your issuance desk.</h1>
              <p className="desk-sub">
                {ROLE_SUMMARY[role] ?? 'Review, sign, and track certificates through the four-role chain.'}
              </p>
            </div>
            <div className="desk-stats">
              <span className="stat-pill">
                <strong>{yourTurn.length}</strong> awaiting you
              </span>
              <span className="stat-pill">
                <strong>{issuedCount}</strong> issued
              </span>
              <span className="stat-pill">
                <strong>{docs.length}</strong> total
              </span>
            </div>
          </header>

          <div className="role-strip" aria-label="Workflow roles">
            {ROLES.map((item, idx) => (
              <div
                key={item.key}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
              >
                <span className={`role-chip ${role === item.key ? 'current' : ''}`}>
                  <span
                    className="role-chip-swatch"
                    style={{ background: item.color }}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
                {idx < ROLES.length - 1 && <span className="role-chip-link" aria-hidden="true" />}
              </div>
            ))}
          </div>

          {error && (
            <p className="verify-error" role="alert" style={{ marginBottom: '1.25rem' }}>
              {error}
            </p>
          )}

          {role === 'drafter' ? (
            <div className="desk-grid">
              {queues}

              <section className="desk-card">
                <div className="desk-card-head">
                  <h2>New certificate</h2>
                  <span className="desk-tag">Schema v{CERTIFICATE_VERSION}</span>
                </div>
                <form className="desk-form" onSubmit={create}>
                  <label>
                    Certificate
                    <select
                      name="kind"
                      value={kind}
                      onChange={(e) => setKind(e.target.value as CertificateKind)}
                    >
                      <option value="income">Income certificate</option>
                      <option value="domicile">Domicile certificate</option>
                    </select>
                  </label>
                  {FORM_FIELDS.map((name) => (
                    <label key={name}>
                      {name === 'particular' ? particularLabel(kind) : LABELS[name]}
                      <input
                        name={name}
                        required
                        type={name === 'issueDate' ? 'date' : 'text'}
                        inputMode={kind === 'income' && name === 'particular' ? 'numeric' : undefined}
                        maxLength={name === 'particular' && kind === 'income' ? 7 : MAX_LENGTHS[name]}
                        placeholder={PLACEHOLDERS[kind][name]}
                      />
                    </label>
                  ))}
                  <button type="submit" className="btn solid" disabled={busy}>
                    {busy ? 'Creating draft…' : 'Create draft'} <Arrow />
                  </button>
                </form>
              </section>
            </div>
          ) : (
            queues
          )}
        </div>
      </section>
    </Shell>
  );
}
