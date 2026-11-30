import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post, session } from '../api';
import { Shell } from '../components/Shell';

export function Login() {
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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
    <Shell>
      <p className="kicker">Officers</p>
      <h1>Sign in</h1>
      <p className="lede">
        The desk is for the four roles. Anyone can <Link to="/verify">verify a certificate</Link>{' '}
        without an account.
      </p>
      <form onSubmit={submit}>
        <label>
          Email
          <input name="email" type="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" required />
        </label>
        <button className="solid" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </Shell>
  );
}
