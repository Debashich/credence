import { useCallback, useEffect, useState, type DragEvent } from 'react';
import {
  LABELS,
  namesForVersion,
  verdict,
  type LineageNode,
  type TrustBundle,
} from '@credence/shared';
import { loadTrust } from '../trust';
import { PageCapture } from '../components/PageCapture';
import { FieldDiff } from '../components/FieldDiff';
import { CustodyChain } from '../components/CustodyChain';
import {
  extractArtifactFromFile,
  runFullVerification,
  type ExtractedArtifact,
  type FullVerificationRun,
} from '../artifact';
import '../verify.css';
import '../inspect.css';

export function ChainInspect() {
  const [trust, setTrust] = useState<TrustBundle | null>(null);
  const [artifact, setArtifact] = useState<ExtractedArtifact | null>(null);
  const [qrDraft, setQrDraft] = useState('');
  const [showQrEditor, setShowQrEditor] = useState(false);

  const [run, setRun] = useState<FullVerificationRun | null>(null);
  const [runId, setRunId] = useState(0);
  const [selectedNode, setSelectedNode] = useState<LineageNode | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const syncTrust = useCallback(async () => {
    const latest = await loadTrust();
    setTrust(latest);
    return latest;
  }, []);

  useEffect(() => {
    syncTrust().catch(e => setError((e as Error).message));
  }, [syncTrust]);

  const executeVerification = useCallback(
    async (qrText: string, pageCanvas?: HTMLCanvasElement) => {
      setBusy(true);
      setError('');
      try {
        const freshTrust = await syncTrust();
        const result = await runFullVerification(qrText, freshTrust, pageCanvas);
        setRun(result);
        setRunId(r => r + 1);

        // Auto-select the fractured block (or final block) in the right-hand inspector
        const broken = result.nodes.find(n => n.status === 'FAIL');
        const lastActive = [...result.nodes].reverse().find(n => n.status !== 'SKIPPED');
        setSelectedNode(broken ?? lastActive ?? result.nodes[0] ?? null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [syncTrust],
  );

  async function handleFile(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const extracted = await extractArtifactFromFile(file);
      setArtifact(extracted);
      setQrDraft(extracted.qrText);
      await executeVerification(extracted.qrText, extracted.pageCanvas);
    } catch (e) {
      setError(`Could not read ${file.name}: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  async function handlePhotoCornerWarp(page: HTMLCanvasElement) {
    if (!artifact) return;
    const updated: ExtractedArtifact = {
      ...artifact,
      pageCanvas: page,
      previewUrl: page.toDataURL('image/png'),
    };
    setArtifact(updated);
    await executeVerification(qrDraft, page);
  }

  function onDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    void handleFile(e.dataTransfer.files?.[0]);
  }

  const overallVerdict = (() => {
    if (!run) return null;
    if (run.parseError) return 'INVALID SIGNATURE';
    if (['merkle', 'drafter', 'reviewer', 'approver', 'issuer'].includes(run.fracturedAt ?? '')) {
      return 'INVALID SIGNATURE';
    }
    if (run.fracturedAt === 'anchor') return 'REVOKED';
    if (!run.rows.length && !run.fracturedAt) return 'AWAITING PAGE SCAN';
    return verdict(true, false, run.rows.map(r => r.status));
  })();

  const verdictClass =
    overallVerdict === 'VERIFIED'
      ? 'verified'
      : overallVerdict === 'TAMPERED'
        ? 'tampered'
        : overallVerdict === 'REVOKED'
          ? 'revoked'
          : overallVerdict === 'INVALID SIGNATURE'
            ? 'invalid'
            : '';

  return (
    <div className="cockpit-shell">
      {/* Compact Top Command Bar */}
      <header className="cockpit-topbar">
        <div className="cockpit-brand">
          <h1>Credence Forensic Verifier</h1>
          {trust && (
            <span className="inspect-pill">
              Trust Synced · {new Date(trust.issuedAt).toLocaleTimeString()} ·{' '}
              {trust.revoked.length} Revoked
            </span>
          )}
        </div>

        <div className="cockpit-actions">
          <button
            type="button"
            className="glass-btn"
            onClick={() => setShowQrEditor(s => !s)}
          >
            {showQrEditor ? 'Hide Raw QR' : '{ } Raw QR Payload'}
          </button>
          <button
            type="button"
            className="glass-btn primary"
            disabled={busy || !qrDraft}
            onClick={() => void executeVerification(qrDraft, artifact?.pageCanvas)}
          >
            {busy ? 'Verifying…' : '↻ Re-run Verification'}
          </button>
        </div>
      </header>

      {/* Optional Raw QR Payload Editor / Paste Box */}
      {showQrEditor && (
        <div className="qr-editor-drawer">
          <textarea
            rows={4}
            placeholder="Paste raw Credence QR JSON payload here or import a file below..."
            value={qrDraft}
            onChange={e => setQrDraft(e.target.value)}
          />
          <div>
            <button
              type="button"
              className="glass-btn primary"
              disabled={busy || !qrDraft.trim()}
              onClick={() => {
                if (!artifact) {
                  setArtifact({ fileName: 'Pasted QR Payload', kind: 'json', qrText: qrDraft });
                }
                void executeVerification(qrDraft, artifact?.pageCanvas);
              }}
            >
              Apply QR Payload &amp; Assemble Chain
            </button>
          </div>
        </div>
      )}

      {/* 3-Column Compact Bento Cockpit */}
      <div className="cockpit-grid">
        {/* LEFT RAIL: Single Dropzone + Verdict + Signed Fields */}
        <aside className="cockpit-rail left">
          <h2 className="rail-section-title">1. Document Intake</h2>

          <label
            className="unified-dropzone"
            onDragOver={e => e.preventDefault()}
            onDrop={onDrop}
          >
            <span className="dropzone-main-label">
              Drop or Import .PDF / Photo / .JSON
            </span>
            <span className="dropzone-sub-label">
              {artifact
                ? `Active: ${artifact.fileName}`
                : 'Auto-extracts QR, runs Ed25519 chain & OCR'}
            </span>
            <input
              type="file"
              accept=".pdf,image/*,.json,application/json"
              hidden
              onChange={e => {
                void handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          {error && (
            <p className="error" style={{ margin: 0, fontSize: '0.76rem' }}>
              {error}
            </p>
          )}

          {/* If user uploaded a raw camera photo (not a PDF), show corner-warp tool inline */}
          {artifact?.kind === 'image' && !artifact.pageCanvas && run?.env && (
            <div className="evidence-card">
              <p className="rail-section-title" style={{ marginBottom: '0.4rem' }}>
                Align Camera Photo Corners
              </p>
              <PageCapture key={run.env.d} onReady={handlePhotoCornerWarp} />
            </div>
          )}

          {overallVerdict && (
            <div className={`verdict-banner ${verdictClass}`}>
              <p className="verdict-title">{overallVerdict}</p>
              <p className="verdict-sub">
                {run?.fracturedAt
                  ? `Chain separated at stage: ${run.fracturedAt.toUpperCase()}`
                  : run?.parseError ?? `Checked at ${run?.ranAt}`}
              </p>
            </div>
          )}

          {typeof run?.whitespaceScore === 'number' && (
            <div className="ink-meter-bar">
              <span>Whitespace Stamp/Ink</span>
              <strong style={{ color: run.whitespaceScore > 25 ? '#fb7185' : '#6ee7b7' }}>
                {run.whitespaceScore}% {run.whitespaceScore > 25 ? '(ANOMALY)' : '(Clean)'}
              </strong>
            </div>
          )}

          {run?.env && (
            <>
              <h2 className="rail-section-title">2. Signed Envelope Fields</h2>
              <div className="compact-field-list">
                {(namesForVersion(run.env.cv) ?? []).map((name, idx) => {
                  const row = run.rows.find(r => r.name === name);
                  const stateClass = row ? row.status.toLowerCase() : '';
                  return (
                    <div key={name} className={`compact-field-row ${stateClass}`}>
                      <div className="compact-field-top">
                        <span>{LABELS[name]}</span>
                        {row && (
                          <span
                            style={{
                              color:
                                row.status === 'MATCH'
                                  ? '#6ee7b7'
                                  : row.status === 'MISMATCH'
                                    ? '#fb7185'
                                    : '#fcd34d',
                            }}
                          >
                            {row.status}
                          </span>
                        )}
                      </div>
                      <span className="compact-field-val">
                        {run.env!.f[idx] || '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </aside>

        {/* CENTER STAGE: Progressive Block-by-Block Chain Canvas */}
        <main className="cockpit-center">
          {run && run.nodes.length > 0 ? (
            <CustodyChain
              nodes={run.nodes}
              runId={runId}
              selectedNodeId={selectedNode?.id ?? null}
              onSelectNode={setSelectedNode}
            />
          ) : (
            <div
              style={{
                flex: 1,
                display: 'grid',
                placeItems: 'center',
                padding: '2rem',
                textAlign: 'center',
                color: '#64748b',
              }}
            >
              <div>
                <p style={{ fontSize: '0.95rem', fontWeight: 600, color: '#94a3b8' }}>
                  Drop a certificate PDF or QR on the left to watch the cryptographic
                  chain assemble
                </p>
                <p style={{ fontSize: '0.78rem' }}>
                  Valid blocks lock vertically in emerald; any contradiction forks out in
                  crimson.
                </p>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT RAIL: Node Cryptographic Evidence & OCR Paper Diff */}
        <aside className="cockpit-rail right">
          <h2 className="rail-section-title">3. Block Evidence &amp; OCR Diff</h2>

          {selectedNode ? (
            <div className="evidence-card">
              <div className="rf-node-top">
                <span className="rf-node-step">Selected Block</span>
                <span className={`rf-status-badge ${selectedNode.status.toLowerCase()}`}>
                  {selectedNode.status}
                </span>
              </div>
              <h3 className="rf-node-title" style={{ marginTop: '0.25rem' }}>
                {selectedNode.label}
              </h3>
              <p className="rf-node-detail" style={{ WebkitLineClamp: 'unset' }}>
                {selectedNode.detail}
              </p>

              <dl className="evidence-kv">
                <div>
                  <dt>Digest / Proof</dt>
                  <dd>{selectedNode.hashPreview}</dd>
                </div>

                {selectedNode.evidence?.keyId && (
                  <div>
                    <dt>Officer Signing Key ID</dt>
                    <dd>{selectedNode.evidence.keyId}</dd>
                  </div>
                )}

                {selectedNode.evidence?.signedAt && (
                  <div>
                    <dt>Attested Timestamp</dt>
                    <dd>{selectedNode.evidence.signedAt}</dd>
                  </div>
                )}

                {selectedNode.evidence?.expected && (
                  <div>
                    <dt>Signed Chain Truth</dt>
                    <dd className="expected">{selectedNode.evidence.expected}</dd>
                  </div>
                )}

                {selectedNode.evidence?.actual && (
                  <div>
                    <dt>Submitted Document Value</dt>
                    <dd
                      className={
                        selectedNode.status === 'FAIL' ? 'actual-bad' : undefined
                      }
                    >
                      {selectedNode.evidence.actual}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          ) : (
            <p className="rf-node-detail">
              Click any block in the center chain to inspect its Ed25519 key, hash
              digest, or OCR comparison.
            </p>
          )}

          {/* Always surface mismatched (or all) OCR crops cleanly in the right rail */}
          {run && run.rows.length > 0 && (
            <>
              <h2 className="rail-section-title">Printed Ink vs. QR Crops</h2>
              <FieldDiff
                rows={
                  run.rows.some(r => r.status === 'MISMATCH')
                    ? run.rows.filter(r => r.status !== 'MATCH')
                    : run.rows
                }
              />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}