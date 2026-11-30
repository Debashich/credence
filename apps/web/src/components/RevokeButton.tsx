import { useState } from 'react';
import { post } from '../api';

export function RevokeButton({ id }: { id: string }) {
  const [message, setMessage] = useState('');

  async function revoke() {
    const reason = window.prompt('Reason for revocation (cannot be undone)');
    if (!reason) return;
    try {
      await post(`/documents/${id}/revoke`, { reason });
      setMessage('Revoked');
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  return (
    <>
      <button onClick={revoke}>Revoke</button> {message}
    </>
  );
}
