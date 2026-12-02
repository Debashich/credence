import { z } from 'zod';

export const ROLES = ['drafter', 'reviewer', 'approver', 'issuer'] as const;
export type Role = (typeof ROLES)[number];

export function roleLabel(role: string): string {
  if (!role) return 'Officer';
  if (role === 'drafter') return 'User';
  return role[0].toUpperCase() + role.slice(1);
}

// Version 1 certificates use the original five fields. Version 2 appends kind and particular.
export const CERTIFICATE_VERSION = 2;

export const CERTIFICATE_KINDS = ['income', 'domicile'] as const;
export type CertificateKind = (typeof CERTIFICATE_KINDS)[number];

// This order is part of the QR format. Do not reorder without a new version.
export const FIELD_NAMES_V1 = [
  'certificateNo',
  'holderName',
  'guardianName',
  'address',
  'issueDate',
] as const;

export const FIELD_NAMES = [...FIELD_NAMES_V1, 'kind', 'particular'] as const;

export type FieldNameV1 = (typeof FIELD_NAMES_V1)[number];
export type FieldName = (typeof FIELD_NAMES)[number];
export type FieldsV1 = Record<FieldNameV1, string>;
export type Fields = Record<FieldName, string> & { kind: CertificateKind };

export function certificateVersionOf(fields: Record<string, string | undefined>): 1 | 2 {
  return fields.kind ? 2 : 1;
}

export function fieldNamesOf(fields: Record<string, string | undefined>) {
  return fields.kind ? FIELD_NAMES : FIELD_NAMES_V1;
}

export function namesForVersion(cv: number) {
  if (cv === 1) return FIELD_NAMES_V1;
  if (cv === 2) return FIELD_NAMES;
  return null;
}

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
    kind: z.enum(CERTIFICATE_KINDS),
    particular: text(40),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.kind === 'income' && !/^[1-9]\d{0,6}$/.test(value.particular)) {
      ctx.addIssue({
        code: 'custom',
        path: ['particular'],
        message: 'Monthly income must be a whole number of rupees, up to 7 digits',
      });
    }
  });

export type CertificateFieldsInput = z.input<typeof CertificateFields>;
export type CertificateFieldsOutput = z.output<typeof CertificateFields>;
