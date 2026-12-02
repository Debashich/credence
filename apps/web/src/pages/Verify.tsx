import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  compareField,
  FIELD_NAMES,
  LABELS,
  namesForVersion,
  regionsFor,
  verdict,
  verifyEnvelope,
  type Envelope,
  type FieldName,
  type TrustBundle,
  type Verdict,
} from '@credence/shared';
import { loadTrust } from '../trust';
import { readFields } from '../ocr';
import { isPdfFile, readPdfRegions, renderPdfFirstPage } from '../pdfPage';
import { QrScanner } from '../components/QrScanner';
import { PageCapture } from '../components/PageCapture';
import { FieldDiff, type Row } from '../components/FieldDiff';
import { Arrow, Shell } from '../components/Shell';
import { CornerMesh, type Block } from '../components/MeshPrimitives';
import '../verify.css';

const VERDICT_NOTE: Record<Verdict, string> = {
  VERIFIED: 'All four Ed25519 signatures, revocation status, and every printed field match.',
  TAMPERED: 'One or more printed fields differ from the cryptographically signed QR payload.',
  REVOKED: 'The cryptographic signatures are intact, but this certificate has been revoked.',
  'INVALID SIGNATURE': 'The QR payload failed signature, Merkle root, or trusted-key verification.',
  'NEEDS MANUAL CHECK': 'Signatures are valid, but one or more printed fields could not be read reliably.',
};

const LEFT_BLOCKS: Block[] = [
  [0, 0, 64, 72, '#4d82f2', 0.85],
  [64, 0, 74, 54, '#2456d6', 0.9],
  [0, 72, 48, 48, '#8eb6ff', 0.58],
  [18, 148, 36, 32, '#c4b0ea', 0.5],
  [14, 240, 34, 30, '#e07a62', 0.42],
  [20, 680, 44, 38, '#8eb6ff', 0.44],
  [76, 738, 42, 34, '#d5e4ff', 0.52],
];

const RIGHT_BLOCKS: Block[] = [
  [1352, 16, 68, 56, '#2456d6', 0.8],
  [1288, 44, 52, 40, '#8eb6ff', 0.54],
  [1366, 98, 44, 38, '#c4b0ea', 0.46],
  [1340, 654, 52, 46, '#c45a8a', 0.64],
  [1382, 706, 58, 92, '#d4533c', 0.88],
  [1294, 742, 76, 52, '#e07a62', 0.72],
];

const LEFT_CHAIN: Block[] = [LEFT_BLOCKS[2], LEFT_BLOCKS[3], LEFT_BLOCKS[4], LEFT_BLOCKS[5], LEFT_BLOCKS[6]];
const RIGHT_CHAIN: Block[] = [RIGHT_BLOCKS[1], RIGHT_BLOCKS[2], RIGHT_BLOCKS[3], RIGHT_BLOCKS[5]];

export function Verify() {
  const [trust, setTrust] = useState<TrustBundle>();
  const [env, setEnv] = useState<Envelope>();
  const [invalid, setInvalid] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fromPdf, setFromPdf] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const readGen = useRef(0);

  function resetAll() {
    readGen.current++;
    setEnv(undefined);
    setRows([]);
    setInvalid('');
    setError('');
    setBusy(false);
    setFromPdf(false);
    setResetKey(k => k + 1);
  }

  useEffect(() => {
    loadTrust().then(setTrust).catch((e) => setError(e.message));
  }, []);

  async function inspect(
    envelope: Envelope,
    source: { file?: File; page?: HTMLCanvasElement },
  ) {
    const gen = ++readGen.current;
    setBusy(true);
    setError('');
    setRows([]);
    setFromPdf(false);
    const names = namesForVersion(envelope.cv) ?? FIELD_NAMES;
    const regions = regionsFor(envelope.cv);
    try {
      if (source.file && isPdfFile(source.file)) {
        setFromPdf(true);
        try {
          const text = await readPdfRegions(source.file, regions);
          if (readGen.current !== gen) return;
          if (names.every((name) => text[name]?.trim())) {
            setRows(
              names.map((name, i) => ({
                name,
                signed: envelope.f[i],
                read: text[name],
                confidence: 100,
                crop: '',
                source: 'text' as const,
                status: compareField(envelope.f[i], text[name], 100),
              })),
            );
            return;
          }
        } catch {
          // A damaged text layer still leaves the page image for OCR.
        }
      }

      const page = source.page ?? (source.file ? await renderPdfFirstPage(source.file, 2400) : undefined);
      if (readGen.current !== gen) return;
      if (!page) return;
      const read = await readFields(page, names, regions);
      if (readGen.current !== gen) return;
      setRows(
        names.map((name, i) => ({
          name,
          signed: envelope.f[i],
          read: read[name as FieldName].text,
          confidence: read[name as FieldName].confidence,
          crop: read[name as FieldName].crop,
          source: 'ocr' as const,
          status: compareField(
            envelope.f[i],
            read[name as FieldName].text,
            read[name as FieldName].confidence,
          ),
        })),
      );
    } catch (e) {
      if (readGen.current !== gen) return;
      setError(`Could not read the page: ${(e as Error).message ?? e}`);
    } finally {
      if (readGen.current === gen) setBusy(false);
    }
  }

  async function onQr(text: string, file?: File) {
    const gen = ++readGen.current;
    setEnv(undefined);
    setRows([]);
    setFromPdf(false);
    setInvalid('');
    setError('');
    try {
      const latest = await loadTrust();
      setTrust(latest);
      const result = await verifyEnvelope(text, latest.keys);
      if (!result.ok) {
        setInvalid(result.reason);
        return;
      }
      setEnv(result.env);
      if (file && isPdfFile(file)) await inspect(result.env, { file });
      else if (readGen.current === gen) setBusy(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function onPage(page: HTMLCanvasElement, file?: File) {
    if (!env) return;
    void inspect(env, { page, file });
  }

  const revoked = !!env && !!trust?.revoked.includes(env.d);
  const overall: Verdict | null = invalid
    ? 'INVALID SIGNATURE'
    : env && (revoked || rows.length)
      ? verdict(true, revoked, rows.map((r) => r.status))
      : null;

  const matchedCount = rows.filter((r) => r.status === 'MATCH').length;
  const mismatchedCount = rows.filter((r) => r.status === 'MISMATCH').length;
  const unreadableCount = rows.filter((r) => r.status === 'UNREADABLE').length;

  return (
    <Shell full>
      <section className="verify-stage">
        <CornerMesh
          className="verify-mesh"
          groups={[LEFT_BLOCKS, RIGHT_BLOCKS]}
          chains={[LEFT_CHAIN, RIGHT_CHAIN]}
        />
        <div className="verify-container">
          <header className="verify-header">
            <div>
              <p className="kicker">Public verification</p>
              <h1>Verify a certificate.</h1>
              <p className="verify-sub">
                Check the four Ed25519 signatures embedded in the QR code, then inspect the printed
                page with offline OCR.
              </p>
            </div>
            <div className="verify-header-side">
              <div className="trust-pill">
                <span className={`trust-dot ${trust ? '' : 'pending'}`} aria-hidden="true" />
                {trust
                  ? `Registry synced · ${new Date(trust.issuedAt).toLocaleString()}`
                  : 'Syncing trust registry…'}
              </div>
              <Link className="disclose-link" to="/disclose">
                Verify selective disclosure <Arrow />
              </Link>
              <Link className="disclose-link" to="/verify/bulk">
                Batch verification <Arrow />
              </Link>
            </div>
          </header>

          <div className="verify-pipeline" aria-label="Verification steps">
            <span className={`pipe-step ${env || invalid ? 'done' : 'active'}`}>
              <span className="pipe-swatch" style={{ background: '#3d78f0' }} aria-hidden="true" />
              01 · Scan QR
            </span>
            <span className="pipe-link" aria-hidden="true" />
            <span className={`pipe-step ${rows.length ? 'done' : env ? 'active' : ''}`}>
              <span className="pipe-swatch" style={{ background: '#e07a62' }} aria-hidden="true" />
              02 · Inspect printed page
            </span>
            <span className="pipe-link" aria-hidden="true" />
            <span className={`pipe-step ${overall ? 'done' : ''}`}>
              <span className="pipe-swatch" style={{ background: '#6d5bd0' }} aria-hidden="true" />
              03 · Final verdict
            </span>
          </div>

          {error && (
            <p className="verify-error" role="alert" style={{ marginBottom: '1.25rem' }}>
              {error}
            </p>
          )}

          {overall && (
            <div className="verdict-banner" data-verdict={overall} role="status">
              <div>
                <h2 className="verdict-title">{overall}</h2>
                <p className="verdict-desc">
                  {invalid ? `${VERDICT_NOTE[overall]} (${invalid})` : VERDICT_NOTE[overall]}
                </p>
              </div>
            </div>
          )}

          <div className="verify-grid">
            <section className="verify-card">
              <div className="verify-card-head">
                <h2>1. Scan the QR code</h2>
                <span className="verify-step-tag">Ed25519 · Merkle Commitment</span>
              </div>

              <QrScanner key={resetKey} onRead={onQr} />

              {invalid && (
                <p className="verify-error" role="alert">
                  Signature check failed: {invalid}
                </p>
              )}

              {env && (
                <>
                  <div className="sig-summary">
                    <span className="check-badge">4/4 Ed25519 signatures valid</span>
                    <span className="check-badge">Merkle root verified</span>
                    <span className={`check-badge ${revoked ? 'bad' : ''}`}>
                      {revoked ? 'Revoked in registry' : 'Not revoked'}
                    </span>
                  </div>

                  <dl className="signed-fields">
                    {(namesForVersion(env.cv) ?? FIELD_NAMES).map((n, i) => (
                      <div key={n}>
                        <dt>{LABELS[n]}</dt>
                        <dd>{env.f[i]}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </section>

            {env ? (
              <section className="verify-card">
                <div className="verify-card-head">
                  <h2>2. Check the printed page</h2>
                  <span className="verify-step-tag">Text layer or OCR</span>
                </div>

                <p className="paper-reminder">
                  {fromPdf
                    ? 'The PDF from step 1 is compared with the signed fields. Photograph the paper below only when you are checking a printout.'
                    : 'The check is not complete until the printed paper or PDF page is read and compared against the signed QR values above.'}
                </p>

                <PageCapture key={env.d} onReady={onPage} />

                {busy && (
                  <p className="ocr-busy">
                    Reading the certificate fields from the page…
                  </p>
                )}

                <FieldDiff rows={rows} />
              </section>
            ) : (
              <section className="verify-card muted-card">
                <div className="verify-card-head">
                  <h2>2. Check the printed page</h2>
                  <span className="verify-step-tag">Waiting for QR</span>
                </div>
                <p className="lede" style={{ marginBottom: 0 }}>
                  Scan or upload a valid certificate QR code in Step 1 to unlock printed-page OCR
                  comparison.
                </p>
              </section>
            )}

            <section
              className={`verify-card ${overall ? 'verdict-card' : 'muted-card'}`}
              data-verdict={overall ?? undefined}
            >
              <div className="verify-card-head">
                <h2>3. Final verdict</h2>
                <span className="verify-step-tag">
                  {overall ? 'Verification Decision' : env ? 'Waiting for page check' : 'Waiting for Steps 1 & 2'}
                </span>
              </div>

              {overall ? (
                <>
                  <div className="verdict-banner" data-verdict={overall} role="status" style={{ marginBottom: '1rem' }}>
                    <div>
                      <h3 className="verdict-title">{overall}</h3>
                      <p className="verdict-desc">
                        {invalid ? `${VERDICT_NOTE[overall]} (${invalid})` : VERDICT_NOTE[overall]}
                      </p>
                    </div>
                  </div>

                  <div className="verdict-gates">
                    <div className={`gate-box ${invalid ? 'fail' : 'pass'}`}>
                      <span className="gate-label">1. QR Signatures &amp; Merkle</span>
                      <strong>{invalid ? `Failed (${invalid})` : '4/4 Ed25519 Valid'}</strong>
                    </div>
                    <div className={`gate-box ${invalid ? 'neutral' : revoked ? 'fail' : 'pass'}`}>
                      <span className="gate-label">2. Revocation Registry</span>
                      <strong>
                        {invalid ? 'Not checked' : revoked ? 'Revoked' : 'Clear (Not revoked)'}
                      </strong>
                    </div>
                    <div
                      className={`gate-box ${
                        !rows.length
                          ? 'neutral'
                          : mismatchedCount > 0
                            ? 'fail'
                            : unreadableCount > 0
                              ? 'warn'
                              : 'pass'
                      }`}
                    >
                      <span className="gate-label">3. Printed Page Fields</span>
                      <strong>
                        {rows.length
                          ? `${matchedCount}/${rows.length} Matched` +
                            (mismatchedCount ? ` · ${mismatchedCount} Mismatched` : '') +
                            (unreadableCount ? ` · ${unreadableCount} Unreadable` : '')
                          : invalid
                            ? 'Skipped (invalid QR)'
                            : 'Awaiting paper check'}
                      </strong>
                    </div>
                  </div>

                  <div className="actions" style={{ marginTop: '1.15rem' }}>
                    <Link className="btn solid" to="/inspect">
                      Open Forensic Chain Inspector <Arrow />
                    </Link>
                    <button type="button" className="btn ghost" onClick={resetAll}>
                      Verify another certificate
                    </button>
                  </div>
                </>
              ) : (
                <div className="verdict-gates">
                  <div className={`gate-box ${env ? 'pass' : 'neutral'}`}>
                    <span className="gate-label">1. QR Signatures &amp; Merkle</span>
                    <strong>{env ? '4/4 Ed25519 Valid' : 'Waiting for QR scan'}</strong>
                  </div>
                  <div className={`gate-box ${env ? 'pass' : 'neutral'}`}>
                    <span className="gate-label">2. Revocation Registry</span>
                    <strong>{env ? 'Clear (Not revoked)' : 'Pending Step 1'}</strong>
                  </div>
                  <div className={`gate-box ${busy ? 'warn' : 'neutral'}`}>
                    <span className="gate-label">3. Printed Page Fields</span>
                    <strong>{busy ? 'Reading page…' : env ? 'Upload page/photo in Step 2' : 'Pending Step 2'}</strong>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </section>
    </Shell>
  );
}
