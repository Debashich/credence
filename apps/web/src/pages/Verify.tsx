import { useEffect, useState } from 'react';
import {
  compareField,
  FIELD_NAMES,
  LABELS,
  verdict,
  verifyEnvelope,
  type Envelope,
  type TrustBundle,
} from '@credence/shared';
import { loadTrust } from '../trust';
import { readFields } from '../ocr';
import { QrScanner } from '../components/QrScanner';
import { PageCapture } from '../components/PageCapture';
import { FieldDiff, type Row } from '../components/FieldDiff';
import { Shell } from '../components/Shell';
import '../verify.css';

export function Verify() {
  const [trust, setTrust] = useState<TrustBundle>();
  const [env, setEnv] = useState<Envelope>();
  const [invalid, setInvalid] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadTrust().then(setTrust).catch((e) => setError(e.message));
  }, []);

  async function onQr(text: string) {
    setEnv(undefined);
    setRows([]);
    setInvalid('');
    setError('');
    try {
      const latest = await loadTrust();
      setTrust(latest);
      const result = await verifyEnvelope(text, latest.keys);
      result.ok ? setEnv(result.env) : setInvalid(result.reason);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function onPage(page: HTMLCanvasElement) {
    if (!env) return;
    setBusy(true);
    setError('');
    setRows([]);
    try {
      const read = await readFields(page);
      setRows(
        FIELD_NAMES.map((name, i) => ({
          name,
          signed: env.f[i],
          read: read[name].text,
          confidence: read[name].confidence,
          crop: read[name].crop,
          status: compareField(env.f[i], read[name].text, read[name].confidence),
        })),
      );
    } catch (e) {
      setError(`Could not read the page: ${(e as Error).message ?? e}`);
    }
    setBusy(false);
  }

  const revoked = !!env && !!trust?.revoked.includes(env.d);
  const overall = invalid
    ? 'INVALID SIGNATURE'
    : env && (revoked || rows.length)
      ? verdict(true, revoked, rows.map((r) => r.status))
      : null;

  return (
    <Shell>
      <p className="kicker">Public check</p>
      <h1>Verify a certificate</h1>
      {trust && (
        <p className="lede">Revocation list last updated {new Date(trust.issuedAt).toLocaleString()}</p>
      )}
      {error && <p className="error">{error}</p>}

      <h2>1. Scan the QR</h2>
      <QrScanner onRead={onQr} />

      {overall && (
        <h2 className="verdict" data-verdict={overall}>
          {overall}
        </h2>
      )}
      {invalid && <p>{invalid}</p>}

      {env && (
        <>
          <p>Four signatures are valid. Signed values:</p>
          <ul className="cards">
            {FIELD_NAMES.map((n, i) => (
              <li key={n}>
                {LABELS[n]}: {env.f[i]}
              </li>
            ))}
          </ul>
          <h2>2. Check the printed page</h2>
          <p className="lede">The result is not complete until the paper is checked.</p>
          <PageCapture key={env.d} onReady={onPage} />
          {busy && <p>Reading the page…</p>}
          <FieldDiff rows={rows} />
        </>
      )}
    </Shell>
  );
}
