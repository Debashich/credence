import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  disclose,
  FIELD_NAMES,
  LABELS,
  namesForVersion,
  verifyDisclosure,
  verifyEnvelope,
  type DisclosureResult,
  type Envelope,
  type FieldName,
  type TrustBundle,
} from '@credence/shared';
import { loadTrust } from '../trust';
import { QrScanner } from '../components/QrScanner';
import { Arrow, Shell } from '../components/Shell';
import { CornerMesh, type Block } from '../components/MeshPrimitives';
import '../disclose.css';

const LEFT_BLOCKS: Block[] = [
  [0, 0, 62, 70, '#4d82f2', 0.85],
  [62, 0, 76, 52, '#2456d6', 0.9],
  [0, 70, 46, 46, '#8eb6ff', 0.56],
  [22, 166, 36, 32, '#c4b0ea', 0.5],
  [16, 684, 46, 38, '#8eb6ff', 0.44],
  [78, 740, 44, 34, '#d5e4ff', 0.52],
];

const RIGHT_BLOCKS: Block[] = [
  [1352, 16, 68, 56, '#6d5bd0', 0.78],
  [1288, 44, 52, 40, '#c4b0ea', 0.56],
  [1366, 98, 44, 38, '#8eb6ff', 0.46],
  [1340, 654, 52, 46, '#c45a8a', 0.64],
  [1382, 706, 58, 92, '#d4533c', 0.88],
  [1294, 742, 76, 52, '#e07a62', 0.72],
];

const LEFT_CHAIN: Block[] = [LEFT_BLOCKS[2], LEFT_BLOCKS[3], LEFT_BLOCKS[4], LEFT_BLOCKS[5]];
const RIGHT_CHAIN: Block[] = [RIGHT_BLOCKS[1], RIGHT_BLOCKS[2], RIGHT_BLOCKS[3], RIGHT_BLOCKS[5]];

export function Disclose() {
  const [trust, setTrust] = useState<TrustBundle>();
  const [envelope, setEnvelope] = useState<Envelope>();
  const [chosen, setChosen] = useState<FieldName[]>([]);
  const [made, setMade] = useState('');
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<DisclosureResult>();
  const [revoked, setRevoked] = useState(false);
  const [holderError, setHolderError] = useState('');
  const [verifierError, setVerifierError] = useState('');
  const names = (envelope && namesForVersion(envelope.cv)) || FIELD_NAMES;

  useEffect(() => {
    loadTrust().then(setTrust).catch((e) => setHolderError(e.message));
  }, []);

  async function onQr(text: string) {
    setHolderError('');
    setMade('');
    setCopied(false);
    setEnvelope(undefined);
    try {
      const latest = await loadTrust();
      setTrust(latest);
      const checked = await verifyEnvelope(text, latest.keys);
      if (checked.ok) {
        setEnvelope(checked.env);
        setChosen([]);
      } else {
        setHolderError(checked.reason);
      }
    } catch (err) {
      setHolderError((err as Error).message);
    }
  }

  async function check(input = pasted) {
    setVerifierError('');
    setResult(undefined);
    try {
      const latest = await loadTrust();
      setTrust(latest);
      const checked = await verifyDisclosure(input, latest.keys);
      setRevoked(checked.ok && latest.revoked.includes(checked.docId));
      setResult(checked);
    } catch (err) {
      setVerifierError((err as Error).message);
    }
  }

  const toggle = (name: FieldName) => {
    setMade('');
    setCopied(false);
    setChosen((current) =>
      current.includes(name) ? current.filter((value) => value !== name) : [...current, name],
    );
  };

  async function makeProof() {
    if (!envelope) return;
    try {
      setHolderError('');
      setCopied(false);
      setMade(JSON.stringify(await disclose(envelope, chosen), null, 2));
    } catch (err) {
      setHolderError((err as Error).message);
    }
  }

  async function copyProof() {
    if (!made) return;
    try {
      await navigator.clipboard.writeText(made);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function loadIntoVerifier() {
    if (!made) return;
    setPasted(made);
    void check(made);
  }

  return (
    <Shell full>
      <section className="disclose-stage">
        <CornerMesh
          className="disclose-mesh"
          groups={[LEFT_BLOCKS, RIGHT_BLOCKS]}
          chains={[LEFT_CHAIN, RIGHT_CHAIN]}
        />
        <div className="disclose-container">
          <header className="disclose-header">
            <div>
              <p className="kicker">Selective disclosure</p>
              <h1>Share only what is needed.</h1>
              <p className="disclose-sub">
                Create a partial Merkle proof from a certificate QR to reveal chosen fields while
                keeping unchosen fields private as salted hashes.
              </p>
            </div>
            <div className="disclose-header-side">
              <div className="trust-pill">
                <span className={`trust-dot ${trust ? '' : 'pending'}`} aria-hidden="true" />
                {trust
                  ? `Registry synced · ${new Date(trust.issuedAt).toLocaleString()}`
                  : 'Syncing trust registry…'}
              </div>
              <Link className="disclose-back-link" to="/verify">
                Full certificate verification <Arrow />
              </Link>
            </div>
          </header>

          <div className="disclose-grid">
            <section className="disclose-card">
              <div className="disclose-card-head">
                <h2>1. Holder · Share fields</h2>
                <span className="disclose-tag">Merkle Partial Proof</span>
              </div>

              <p className="disclose-note">
                Scan or upload your certificate QR code, choose which fields to disclose, and
                generate a proof JSON to send to a verifier.
              </p>

              <QrScanner onRead={onQr} />

              {holderError && (
                <p className="verify-error" role="alert">
                  {holderError}
                </p>
              )}

              {envelope && (
                <>
                  <div className="disclose-toolbar">
                    <span className="check-badge">4/4 Ed25519 signatures verified</span>
                    <div className="disclose-toolbar-actions">
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          setMade('');
                          setChosen([...names]);
                        }}
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          setMade('');
                          setChosen([]);
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="disclose-options">
                    {names.map((name, index) => {
                      const isShown = chosen.includes(name);
                      return (
                        <label
                          key={name}
                          className={`disclose-option ${isShown ? 'selected' : ''}`}
                        >
                          <span className="disclose-option-left">
                            <input
                              type="checkbox"
                              checked={isShown}
                              onChange={() => toggle(name)}
                            />
                            <span>
                              <span className="disclose-option-label">{LABELS[name]}</span>
                              <span className="disclose-option-value">{envelope.f[index]}</span>
                            </span>
                          </span>
                          <span className={`disclose-state-pill ${isShown ? 'shown' : 'hidden'}`}>
                            {isShown ? 'Revealed' : 'Hidden hash'}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="btn solid"
                    disabled={!chosen.length}
                    onClick={makeProof}
                  >
                    Make proof ({chosen.length} selected) <Arrow />
                  </button>

                  {made && (
                    <div className="proof-output">
                      <textarea
                        className="disclose-textarea"
                        readOnly
                        rows={7}
                        value={made}
                        aria-label="Generated selective disclosure proof"
                      />
                      <div className="actions">
                        <button type="button" className="btn ghost" onClick={copyProof}>
                          {copied ? 'Copied proof' : 'Copy proof'}
                        </button>
                        <button type="button" className="btn ghost" onClick={loadIntoVerifier}>
                          Test in Verifier <Arrow />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="disclose-card">
              <div className="disclose-card-head">
                <h2>2. Verifier · Check proof</h2>
                <span className="disclose-tag">Offline Crypto Check</span>
              </div>

              <p className="disclose-note">
                Paste a holder’s disclosure proof below. Only the disclosed values are visible;
                hidden fields remain salted hashes in the Merkle tree.
              </p>

              <textarea
                className="disclose-textarea"
                rows={7}
                value={pasted}
                placeholder='{"t":"credence.disclosure","v":1,...}'
                aria-label="Paste selective disclosure proof JSON"
                onChange={(event) => {
                  setPasted(event.target.value);
                  setResult(undefined);
                  setVerifierError('');
                }}
              />

              <div className="actions" style={{ marginTop: '0.75rem' }}>
                <button
                  type="button"
                  className="btn solid"
                  disabled={!pasted.trim()}
                  onClick={() => void check()}
                >
                  Check proof <Arrow />
                </button>
                {pasted && (
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      setPasted('');
                      setResult(undefined);
                      setVerifierError('');
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>

              {verifierError && (
                <p className="verify-error" role="alert">
                  {verifierError}
                </p>
              )}

              {result && !result.ok && (
                <p className="verify-error" role="alert">
                  INVALID: {result.reason}
                </p>
              )}

              {result?.ok && (
                <div className={`disclose-result ${revoked ? 'revoked' : ''}`} role="status">
                  <h3>{revoked ? 'REVOKED' : 'Signatures valid for shown fields'}</h3>
                  <p className="lede" style={{ marginBottom: '0.65rem', fontSize: '0.86rem' }}>
                    {revoked
                      ? 'The cryptographic proof is valid, but this certificate has been revoked.'
                      : 'All four Ed25519 signatures and the Merkle commitment verified offline.'}
                  </p>
                  <dl className="signed-fields">
                    {result.names.map((name) => (
                      <div key={name}>
                        <dt>{LABELS[name]}</dt>
                        <dd>
                          {name in result.shown ? (
                            result.shown[name]
                          ) : (
                            <span className="disclose-redacted">
                              Withheld (verified by Merkle leaf hash)
                            </span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </section>
          </div>
        </div>
      </section>
    </Shell>
  );
}
