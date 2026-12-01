import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post, session } from '../api';
import { Arrow, Shell } from '../components/Shell';
import { Blocks, mid, pathOf, type Block } from '../components/MeshPrimitives';
import '../login.css';

const LEFT_CORNER: Block[] = [
  [0, 0, 74, 86, '#4d82f2', 0.92],
  [74, 0, 88, 64, '#2456d6', 0.94],
  [0, 86, 62, 58, '#8eb6ff', 0.65],
  [62, 64, 72, 48, '#5c90f6', 0.7],
  [24, 152, 44, 38, '#c4b0ea', 0.55],
  [88, 126, 38, 32, '#e07a62', 0.5],
  [18, 224, 36, 32, '#d5e4ff', 0.45],
];

const RIGHT_CORNER: Block[] = [
  [1296, 690, 76, 84, '#e07a62', 0.85],
  [1372, 650, 68, 110, '#d4533c', 0.92],
  [1216, 738, 80, 56, '#f3c2b6', 0.72],
  [1318, 616, 54, 48, '#c45a8a', 0.68],
  [1246, 668, 46, 40, '#b9a6e0', 0.58],
  [1146, 748, 50, 38, '#8eb6ff', 0.48],
  [1386, 560, 40, 38, '#d5e4ff', 0.48],
];

const BOTTOM_LEFT: Block[] = [
  [36, 706, 52, 44, '#8eb6ff', 0.45],
  [98, 748, 46, 36, '#d5e4ff', 0.55],
  [172, 718, 42, 34, '#e07a62', 0.35],
];

const TOP_RIGHT: Block[] = [
  [1336, 18, 68, 54, '#2456d6', 0.78],
  [1264, 38, 60, 44, '#8eb6ff', 0.55],
  [1352, 86, 48, 40, '#c4b0ea', 0.48],
];

const LEFT_CHAIN: Block[] = [
  LEFT_CORNER[2],
  LEFT_CORNER[4],
  LEFT_CORNER[5],
  LEFT_CORNER[6],
  BOTTOM_LEFT[0],
  BOTTOM_LEFT[1],
];

const RIGHT_CHAIN: Block[] = [
  TOP_RIGHT[1],
  TOP_RIGHT[2],
  RIGHT_CORNER[6],
  RIGHT_CORNER[3],
  RIGHT_CORNER[4],
  RIGHT_CORNER[2],
  RIGHT_CORNER[5],
];

const ROLES = [
  { label: 'Drafter', color: '#3d78f0' },
  { label: 'Reviewer', color: '#8eb4ff' },
  { label: 'Approver', color: '#e07a62' },
  { label: 'Issuer', color: '#6d5bd0' },
];

export function Login() {
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const f = new FormData(e.currentTarget);
    try {
      const r = await post<{ token: string; role: string }>('/auth/login', {
        email: f.get('email'),
        password: f.get('password'),
      });
      session.save(r.token, r.role);
      nav('/dashboard');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell full>
      <section className="login-stage">
        <LoginMesh />
        <div className="login-layout">
          <div className="login-intro">
            <p className="kicker">Officer access</p>
            <h1>Sign in to the Issuance Desk.</h1>
            <p className="lede login-lede">
              Each certificate passes through four signed stages before PDF issuance and
              anchoring.
            </p>

            <div className="role-chain" aria-label="Signing workflow roles">
              {ROLES.map((role, index) => (
                <div key={role.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span className="role-node">
                    <span className="role-swatch" style={{ background: role.color }} aria-hidden="true" />
                    {role.label}
                  </span>
                  {index < ROLES.length - 1 && <span className="role-link" aria-hidden="true" />}
                </div>
              ))}
            </div>

            <div className="login-callout">
              <p>Checking a certificate? Public verification works without an account.</p>
              <Link to="/verify">
                Verify a certificate <Arrow />
              </Link>
            </div>
          </div>

          <div className="login-card">
            <div className="login-card-head">
              <h2 className="login-card-title">Desk credentials</h2>
              <span className="login-card-badge">Ed25519 · Role Auth</span>
            </div>

            <form className="login-form" onSubmit={submit}>
              <label className="login-field">
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="drafter@demo.local"
                />
              </label>

              <label className="login-field">
                Password
                <div className="login-input-wrap">
                  <input
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    data-has-toggle="true"
                  />
                  <button
                    type="button"
                    className="login-toggle"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              {error && (
                <p className="login-error" role="alert">
                  {error}
                </p>
              )}

              <div className="login-actions">
                <button type="submit" className="solid login-submit" disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign in'} <Arrow />
                </button>
              </div>
            </form>

            <p className="login-note">
              Your session token is kept in this browser tab only. Return to the{' '}
              <Link to="/">home page</Link> or switch roles anytime by signing out from the desk.
            </p>
          </div>
        </div>
      </section>
    </Shell>
  );
}

function LoginMesh() {
  const joints = [...LEFT_CHAIN, ...RIGHT_CHAIN].map(mid);
  return (
    <svg className="login-mesh" viewBox="0 0 1440 820" preserveAspectRatio="none" aria-hidden="true">
      <Blocks items={LEFT_CORNER} />
      <Blocks items={RIGHT_CORNER} />
      <Blocks items={BOTTOM_LEFT} />
      <Blocks items={TOP_RIGHT} />
      <g fill="none" stroke="#1a1a1a" strokeWidth="1.2">
        <path d={pathOf(LEFT_CHAIN)} />
        <path d={pathOf(RIGHT_CHAIN)} />
      </g>
      {joints.map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          x={x - 4.5}
          y={y - 4.5}
          width="9"
          height="9"
          fill="#fff"
          stroke="#1a1a1a"
          strokeWidth="1.4"
        />
      ))}
    </svg>
  );
}
