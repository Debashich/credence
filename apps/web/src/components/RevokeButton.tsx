import { useState, type FormEvent } from 'react';
import { post } from '../api';

export function RevokeButton({
  id,
  onRevoked,
}: {
  id: string;
  onRevoked?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3 || busy) {
      setIsError(true);
      setMessage('Please enter a revocation reason (3–200 characters).');
      return;
    }
    setBusy(true);
    setMessage('');
    setIsError(false);
    try {
      await post(`/documents/${id}/revoke`, { reason: trimmed });
      setOpen(false);
      setReason('');
      setMessage('Certificate revoked and recorded in trust registry.');
      onRevoked?.();
    } catch (err) {
      setIsError(true);
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn ghost"
        disabled={busy}
        onClick={() => {
          setOpen((v) => !v);
          setMessage('');
        }}
      >
        {open ? 'Cancel revocation' : 'Revoke certificate'}
      </button>

      {open && (
        <form className="revoke-box" onSubmit={submit}>
          <input
            className="revoke-input"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={3}
            maxLength={200}
            required
            placeholder="Reason for revocation (cannot be undone)"
            aria-label="Reason for revocation"
          />
          <button type="submit" className="btn solid" disabled={busy}>
            {busy ? 'Revoking…' : 'Confirm revoke'}
          </button>
        </form>
      )}

      {message && (
        <span
          className={isError ? 'verify-error' : 'check-badge bad'}
          role="status"
          style={isError ? { width: '100%' } : undefined}
        >
          {message}
        </span>
      )}
    </>
  );
}
