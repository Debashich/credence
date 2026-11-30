export type FieldStatus = 'MATCH' | 'MISMATCH' | 'UNREADABLE';
export type Verdict =
  | 'VERIFIED'
  | 'TAMPERED'
  | 'REVOKED'
  | 'INVALID SIGNATURE'
  | 'NEEDS MANUAL CHECK';

export const MIN_CONFIDENCE = 80; // starting value; tune on real printouts

// Only Unicode form, invisible joiners, spacing and letter case are ignored.
export const normalise = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[\u200C\u200D]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export function compareField(
  signed: string,
  read: string,
  confidence: number,
  min = MIN_CONFIDENCE,
): FieldStatus {
  if (!normalise(read) || !(confidence >= min)) return 'UNREADABLE';
  return normalise(signed) === normalise(read) ? 'MATCH' : 'MISMATCH';
}

export function verdict(
  signatureOk: boolean,
  revoked: boolean,
  fields: FieldStatus[],
): Verdict {
  if (!signatureOk) return 'INVALID SIGNATURE';
  if (revoked) return 'REVOKED';
  if (fields.includes('MISMATCH')) return 'TAMPERED';
  if (!fields.length || fields.includes('UNREADABLE')) return 'NEEDS MANUAL CHECK';
  return 'VERIFIED';
}
