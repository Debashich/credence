import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { session, useSession } from '../api';
import { RoleSwitcher } from './RoleSwitcher';

export function Shell({ children, full = false }: { children: ReactNode; full?: boolean }) {
  const nav = useNavigate();
  const { token } = useSession();
  const signedIn = Boolean(token);
  const desk = signedIn ? '/dashboard' : '/login';

  return (
    <div className="shell">
      <header className="top">
        <Link className="brand" to="/">
          <Mark />
          Credence
        </Link>
        <nav>
          <Link to="/verify">Verify</Link>
          <Link to={desk}>Issue</Link>
          <Link to="/verify/bulk">Bulk upload</Link>
          <Link to="/inspect">Inspect</Link>
        </nav>
        <div className="top-actions">
          <RoleSwitcher />
          {/* <Link className="icon-btn" to="/verify" aria-label="Verify a certificate">
            <SearchIcon />
          </Link> */}
          {signedIn ? (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                session.clear();
                nav('/');
              }}
            >
              Sign out
            </button>
          ) : (
            <Link className="btn ghost" to="/login">
              Sign in
            </Link>
          )}
          <Link className="btn solid" to={signedIn ? desk : '/verify'}>
            {signedIn ? 'Desk' : 'Verify'} <Arrow />
          </Link>
        </div>
      </header>
      {full ? children : <div className="sheet">{children}</div>}
    </div>
  );
}

export function Arrow() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8h9M8.5 4.5 12.5 8 8.5 11.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function Mark() {
  return (
    <svg className="mark" viewBox="0 0 18 18" aria-hidden="true">
      <rect width="8" height="8" fill="#3d78f0" />
      <rect x="10" width="8" height="8" fill="#8eb4ff" />
      <rect y="10" width="8" height="8" fill="#e07a62" />
      <rect x="10" y="10" width="8" height="8" fill="#6d5bd0" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M15.2 15.2 L20 20" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
