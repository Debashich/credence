import { useState } from 'react';
import {
  disclose,
  FIELD_NAMES,
  LABELS,
  verifyDisclosure,
  verifyEnvelope,
  type DisclosureResult,
  type Envelope,
  type FieldName,
} from '@credence/shared';
import { loadTrust } from '../trust';
import { QrScanner } from '../components/QrScanner';

export function Disclose() {
  const [envelope, setEnvelope] = useState<Envelope>();
  const [chosen, setChosen] = useState<FieldName[]>([]);
  const [made, setMade] = useState('');
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<DisclosureResult>();
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState('');

  async function onQr(text: string) {
    setError('');
    setMade('');
    setEnvelope(undefined);
    try {
      const trust = await loadTrust();
      const checked = await verifyEnvelope(text, trust.keys);
      if (checked.ok) setEnvelope(checked.env);
      else setError(checked.reason);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function check() {
    setError('');
    setResult(undefined);
    try {
      const trust = await loadTrust();
      const checked = await verifyDisclosure(pasted, trust.keys);
      setRevoked(checked.ok && trust.revoked.includes(checked.docId));
      setResult(checked);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const toggle = (name: FieldName) => {
    setMade('');
    setChosen(current => current.includes(name)
      ? current.filter(value => value !== name)
      : [...current, name]);
  };

  async function makeProof() {
    if (!envelope) return;
    try {
      setError('');
      setMade(JSON.stringify(await disclose(envelope, chosen)));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <main>
      <h1>Share only some fields</h1>
      {error && <p className="error">{error}</p>}

      <h2>Holder</h2>
      <QrScanner onRead={onQr} />
      {envelope && <>
        {FIELD_NAMES.map((name, index) => (
          <p key={name}>
            <input
              type="checkbox"
              checked={chosen.includes(name)}
              onChange={() => toggle(name)}
            /> {LABELS[name]}: {envelope.f[index]}
          </p>
        ))}
        <button disabled={!chosen.length} onClick={makeProof}>Make proof</button>
        {made && <textarea readOnly rows={6} value={made} style={{ width: '100%' }} />}
      </>}

      <h2>Verifier</h2>
      <textarea
        rows={6}
        value={pasted}
        style={{ width: '100%' }}
        onChange={event => {
          setPasted(event.target.value);
          setResult(undefined);
        }}
      />
      <button onClick={check}>Check proof</button>
      {result && !result.ok && <p className="error">INVALID: {result.reason}</p>}
      {result?.ok && <>
        <h3>{revoked ? 'REVOKED' : 'Signatures valid for the shown fields'}</h3>
        <ul>{FIELD_NAMES.filter(name => name in result.shown).map(name => (
          <li key={name}>{LABELS[name]}: {result.shown[name]}</li>
        ))}</ul>
      </>}
    </main>
  );
}