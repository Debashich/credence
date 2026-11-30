import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CERTIFICATE_VERSION, FIELD_NAMES, LABELS } from '@credence/shared';
import { get, post, session, type Doc } from '../api';
import { Shell } from '../components/Shell';

const TURN: Record<string, string> = {
  drafter: 'DRAFT',
  reviewer: 'IN_REVIEW',
  approver: 'IN_APPROVAL',
  issuer: 'READY_TO_ISSUE',
};

export function Dashboard() {
  const nav = useNavigate();
  const role = session.role();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get<Doc[]>('/documents').then(setDocs).catch((e) => setError(e.message));
  }, []);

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

  const list = (items: Doc[]) =>
    items.length ? (
      <ul className="cards">
        {items.map((d) => (
        <li key={d.id}>
          <Link to={`/doc/${d.id}`}>{d.fields.certificateNo}</Link>
          <span> · {d.status}</span>
        </li>
        ))}
      </ul>
    )     : (
      <p className="lede">Nothing here.</p>
    );

  return (
    <Shell>
      <p className="kicker">{role}</p>
      <h1>Your desk</h1>
      {error && <p className="error">{error}</p>}
      <h2>Your turn</h2>
      {list(docs.filter((d) => d.status === TURN[role]))}
      <h2>Others</h2>
      {list(docs.filter((d) => d.status !== TURN[role]))}
      {role === 'drafter' && (
        <form onSubmit={create}>
          <h2>New certificate (v{CERTIFICATE_VERSION})</h2>
          {FIELD_NAMES.map((name) => (
            <label key={name}>
              {LABELS[name]}
              <input name={name} required type={name === 'issueDate' ? 'date' : 'text'} />
            </label>
          ))}
          <button className="solid" disabled={busy}>
            {busy ? 'Creating…' : 'Create draft'}
          </button>
        </form>
      )}
    </Shell>
  );
}
