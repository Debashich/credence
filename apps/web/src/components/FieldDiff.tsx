import { LABELS, type FieldName, type FieldStatus } from '@credence/shared';

export interface Row {
  name: FieldName;
  signed: string;
  read: string;
  confidence: number;
  crop: string;
  status: FieldStatus;
}

export function FieldDiff({ rows }: { rows: Row[] }) {
  return (
    <div>
      {rows.map((r) => (
        <section key={r.name} className={`field ${r.status.toLowerCase()}`}>
          <h3>
            {LABELS[r.name]}: {r.status}
          </h3>
          <p>
            Signed value: <b>{r.signed}</b>
          </p>
          <img src={r.crop} alt={`Paper area for ${LABELS[r.name]}`} />
          <p>
            Read from paper: {r.read || '(nothing)'} ({Math.round(r.confidence)}%)
          </p>
        </section>
      ))}
    </div>
  );
}
