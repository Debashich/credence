import { LABELS, particularLabel, type FieldName, type FieldStatus } from '@credence/shared';

export interface Row {
  name: FieldName;
  signed: string;
  read: string;
  confidence: number;
  crop: string;
  status: FieldStatus;
  source?: 'text' | 'ocr';
}

export function FieldDiff({ rows }: { rows: Row[] }) {
  if (!rows.length) return null;
  const kind = rows.find((row) => row.name === 'kind')?.signed ?? '';

  return (
    <div className="diff-list">
      {rows.map((r) => (
        <section key={r.name} className={`field-card ${r.status.toLowerCase()}`}>
          <div className="field-card-head">
            <h3>{r.name === 'particular' ? particularLabel(kind) : LABELS[r.name]}</h3>
            <div className="field-card-meta">
              {r.source === 'text' ? (
                <span className="conf-pill">Text layer</span>
              ) : (
                <span className="conf-pill">{Math.round(r.confidence)}% OCR confidence</span>
              )}
              <span className={`status-pill ${r.status.toLowerCase()}`}>{r.status}</span>
            </div>
          </div>

          <div className="field-compare">
            <div className="field-val">
              <span className="field-val-label">Signed in QR</span>
              <strong>{r.signed}</strong>
            </div>
            <div className="field-val">
              <span className="field-val-label">Read from paper</span>
              <strong>{r.read || '(nothing detected)'}</strong>
            </div>
          </div>

          {r.crop && (
            <div className="field-crop-wrap">
              <span className="field-val-label">Inspected paper crop</span>
              <img src={r.crop} alt={`Paper area for ${LABELS[r.name]}`} />
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
