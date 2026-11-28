import { z } from 'zod';

export const ROLES = ['drafter', 'reviewer', 'approver', 'issuer'] as const;
export type Role = (typeof ROLES)[number];

export const CERTIFICATE_VERSION = 1;

// This order is part of the QR format. Do not reorder without a new version.
export const FIELD_NAMES = [
  'certificateNo',
  'holderName',
  'guardianName',
  'address',
  'issueDate',
] as const;

export type FieldName = (typeof FIELD_NAMES)[number];
export type Fields = Record<FieldName, string>;

const text = (max: number) =>
  z
    .string()
    .transform(s => s.normalize('NFC').trim())
    .pipe(z.string().min(1).max(max));

export function isCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const CertificateFields = z
  .object({
    certificateNo: text(30),
    holderName: text(60),
    guardianName: text(60),
    address: text(120),
    issueDate: z.string().refine(isCalendarDate, 'Not a real date'),
  })
  .strict();

export type CertificateFieldsInput = z.input<typeof CertificateFields>;
export type CertificateFieldsOutput = z.output<typeof CertificateFields>;
