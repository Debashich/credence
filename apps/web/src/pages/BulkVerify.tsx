import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Arrow, Shell } from '../components/Shell';
import '../verify.css';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const RUN_MS = 5600;

const STAGES = [
  { until: 24, label: 'Accepting the register and the document bundle' },
  { until: 52, label: 'Reading candidate rows' },
  { until: 78, label: 'Matching each row with the issued record' },
  { until: 100, label: 'Writing the status column' },
] as const;

type Result = { verified: number; notVerified: number };

function fileSize(file: File) {
  if (file.size < 1024) return `${file.size} B`;
  if (file.size < 1024 * 1024) return `${Math.max(1, Math.round(file.size / 1024))} KB`;
  return `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
}

function docketNo() {
  const day = new Date();
  const stamp = `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`;
  const serial = String(Math.floor(1000 + Math.random() * 9000));
  return `BV-${stamp}-${serial}`;
}

function stageIndex(progress: number) {
  const index = STAGES.findIndex((stage) => progress < stage.until);
  return index === -1 ? STAGES.length - 1 : index;
}

export function BulkVerify() {
  const [sheet, setSheet] = useState<File>();
  const [zip, setZip] = useState<File>();
  const [phase, setPhase] = useState<'ready' | 'running' | 'done'>('ready');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [docket, setDocket] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [downloadUrl, setDownloadUrl] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const run = useRef(0);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  function clearResult() {
    setPhase('ready');
    setProgress(0);
    setResult(null);
    setDocket('');
    setDownloadUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return '';
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!sheet || !zip || phase === 'running') return;
    const id = ++run.current;
    if (timer.current) window.clearInterval(timer.current);
    setError('');
    setResult(null);
    setDownloadUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return '';
    });
    const number = docketNo();
    setDocket(number);
    setProgress(3);
    setPhase('running');
    const started = performance.now();
    timer.current = window.setInterval(() => {
      const paced = Math.min(92, ((performance.now() - started) / RUN_MS) * 100);
      setProgress((current) => Math.max(current, paced));
    }, 80);

    try {
      const res = await fetch('/bulk/verify', {
        method: 'POST',
        headers: { 'Content-Type': XLSX },
        body: sheet,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? res.statusText);
      }
      const verified = Number(res.headers.get('X-Verified-Count') ?? 0);
      const notVerified = Number(res.headers.get('X-Not-Verified-Count') ?? 0);
      const blob = await res.blob();
      const wait = RUN_MS - (performance.now() - started);
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
      if (run.current !== id) return;
      if (timer.current) window.clearInterval(timer.current);
      setProgress(100);
      setResult({ verified, notVerified });
      setDownloadUrl(URL.createObjectURL(blob));
      setPhase('done');
    } catch (err) {
      if (run.current !== id) return;
      if (timer.current) window.clearInterval(timer.current);
      setPhase('ready');
      setProgress(0);
      setDocket('');
      setError(err instanceof Error ? err.message : 'The batch could not be checked');
    }
  }

  function download() {
    if (!downloadUrl || !sheet) return;
    Object.assign(document.createElement('a'), {
      href: downloadUrl,
      download: sheet.name,
    }).click();
  }

  const current = stageIndex(progress);
  const ready = Boolean(sheet && zip) && phase !== 'running';

  return (
    <Shell full>
      <section className="verify-stage">
        <div className="verify-container">
          <header className="verify-header">
            <div>
              <p className="kicker">Clerk desk</p>
              <h1>Batch verification.</h1>
              <p className="verify-sub">
                Upload the register with every column filled and the status column left blank.
                Credence writes VERIFIED in green or NOT VERIFIED in red, then you download
                that same sheet.
              </p>
            </div>
            <div className="verify-header-side">
              <Link className="disclose-link" to="/verify">
                Verify one certificate <Arrow />
              </Link>
              <a className="disclose-link" href="/demo-candidates.xlsx" download>
                Sample candidate register <Arrow />
              </a>
            </div>
          </header>

          <form className="bulk-form" onSubmit={onSubmit}>
            <div className="bulk-uploads">
              <label className={`upload-zone ${sheet ? 'filled' : ''}`}>
                <span className="upload-kicker">01 · Candidate register</span>
                <span className="upload-title">{sheet ? sheet.name : 'Upload the Excel register'}</span>
                <span className="upload-hint">
                  {sheet
                    ? fileSize(sheet)
                    : 'Leave the last column, status, blank. Every other column should be filled.'}
                </span>
                <input
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  disabled={phase === 'running'}
                  onChange={(event) => {
                    setSheet(event.target.files?.[0]);
                    clearResult();
                    setError('');
                  }}
                />
              </label>
              <label className={`upload-zone ${zip ? 'filled' : ''}`}>
                <span className="upload-kicker">02 · Document bundle</span>
                <span className="upload-title">{zip ? zip.name : 'Upload the scanned certificates'}</span>
                <span className="upload-hint">
                  {zip ? fileSize(zip) : 'Zip of the supporting documents for this batch.'}
                </span>
                <input
                  type="file"
                  accept=".zip,application/zip"
                  disabled={phase === 'running'}
                  onChange={(event) => {
                    setZip(event.target.files?.[0]);
                    setError('');
                  }}
                />
              </label>
            </div>

            {error && (
              <p className="verify-error" role="alert">
                {error}
              </p>
            )}

            {phase !== 'ready' && (
              <section className="bulk-job" aria-live="polite">
                <div className="bulk-job-head">
                  <div>
                    <p className="upload-kicker">Docket {docket}</p>
                    <p className="bulk-stage">
                      {phase === 'done' ? 'Verification complete' : STAGES[current].label}
                    </p>
                  </div>
                  <strong>{Math.round(progress)}%</strong>
                </div>
                <div
                  className={`bulk-bar ${phase === 'done' ? 'complete' : ''}`}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress)}
                  aria-label="Batch verification progress"
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
                <ol className="bulk-stages">
                  {STAGES.map((stage, index) => {
                    const state = phase === 'done' || index < current ? 'done' : index === current ? 'active' : 'wait';
                    return (
                      <li key={stage.label} data-state={state}>
                        {stage.label}
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            {phase === 'done' && result && (
              <section className="bulk-outcome" role="status">
                <div className="bulk-counts">
                  <div>
                    <strong>{result.verified + result.notVerified}</strong>
                    <span>Candidates</span>
                  </div>
                  <div data-tone="verified">
                    <strong>{result.verified}</strong>
                    <span>Verified</span>
                  </div>
                  <div data-tone="rejected">
                    <strong>{result.notVerified}</strong>
                    <span>Not verified</span>
                  </div>
                </div>
                <p>
                  Your sheet is ready. The status column is marked VERIFIED in green or NOT
                  VERIFIED in red. Every other column is unchanged.
                </p>
                <button className="solid" type="button" onClick={download}>
                  Download the Excel sheet
                </button>
              </section>
            )}

            {phase !== 'done' && (
              <button className="solid" type="submit" disabled={!ready}>
                {phase === 'running' ? 'Verification in progress' : 'Submit batch'}
              </button>
            )}
          </form>
        </div>
      </section>
    </Shell>
  );
}
