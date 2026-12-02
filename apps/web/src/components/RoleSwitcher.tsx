import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  isSwitchableOfficerRole,
  OFFICER_SWITCH_ROLES,
  post,
  session,
  useSession,
  type OfficerSwitchRole,
} from '../api';

const META: Record<OfficerSwitchRole, { label: string; color: string; email: string }> = {
  reviewer: { label: 'Reviewer', color: '#8eb4ff', email: 'reviewer@demo.local' },
  approver: { label: 'Approver', color: '#e07a62', email: 'approver@demo.local' },
  issuer: { label: 'Issuer', color: '#6d5bd0', email: 'issuer@demo.local' },
};

export function RoleSwitcher() {
  const { token, role, savedRoles } = useSession();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [promptRole, setPromptRole] = useState<OfficerSwitchRole | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setPromptRole(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPromptRole(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!token || !isSwitchableOfficerRole(role)) return null;

  const activeMeta = META[role];

  function onSelect(target: OfficerSwitchRole) {
    if (target === role) {
      setOpen(false);
      setPromptRole(null);
      return;
    }
    setError('');
    if (session.switchRole(target)) {
      setPromptRole(null);
      setOpen(false);
      return;
    }
    setEmail(META[target].email);
    setPassword('');
    setPromptRole(target);
  }

  async function submitCredentials(e: FormEvent) {
    e.preventDefault();
    if (!promptRole || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await post<{ token: string; role: string }>('/auth/login', {
        email: email.trim(),
        password,
      });
      if (!isSwitchableOfficerRole(r.role)) {
        setError(`Account signed in as ${r.role}. Use a reviewer, approver, or issuer account.`);
        return;
      }
      session.save(r.token, r.role);
      setPromptRole(null);
      setPassword('');
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={wrapRef} className="role-switcher-wrap">
      <button
        type="button"
        className="account-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          setOpen((v) => !v);
          setError('');
        }}
      >
        <span
          className="role-switch-swatch"
          style={{ background: activeMeta.color }}
          aria-hidden="true"
        />
        <span className="account-trigger-label">{activeMeta.label}</span>
        <span className="account-chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className="account-menu" role="menu" aria-label="Switch officer account">
          <div className="account-menu-head">
            <span>Switch officer account</span>
            <span className="account-menu-count">{savedRoles.length}/3 linked</span>
          </div>

          <div className="account-menu-list">
            {OFFICER_SWITCH_ROLES.map((item) => {
              const active = role === item;
              const cached = savedRoles.includes(item);
              const meta = META[item];
              return (
                <button
                  key={item}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={`account-menu-item ${active ? 'active' : ''}`}
                  onClick={() => onSelect(item)}
                >
                  <span className="account-menu-left">
                    <span
                      className="role-switch-swatch"
                      style={{ background: meta.color }}
                      aria-hidden="true"
                    />
                    <span className="account-menu-text">
                      <strong>{meta.label}</strong>
                      <span>{meta.email}</span>
                    </span>
                  </span>
                  <span className={`account-state ${active ? 'active' : cached ? 'ready' : ''}`}>
                    {active ? 'Active' : cached ? 'Switch' : 'Log in'}
                  </span>
                </button>
              );
            })}
          </div>

          {promptRole && (
            <form className="account-login-box" onSubmit={submitCredentials}>
              <div className="role-switch-pop-head">
                <strong>Add {META[promptRole].label} to switcher</strong>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setPromptRole(null);
                    setError('');
                  }}
                >
                  Cancel
                </button>
              </div>
              <label className="role-switch-field">
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="role-switch-field">
                Password
                <input
                  type="password"
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password once for this tab"
                />
              </label>
              {error && (
                <p
                  className="verify-error"
                  role="alert"
                  style={{ margin: 0, padding: '0.45rem 0.6rem', fontSize: '0.78rem' }}
                >
                  {error}
                </p>
              )}
              <button type="submit" className="btn solid" disabled={busy}>
                {busy ? 'Switching…' : `Log in & switch`}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
