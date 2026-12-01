import { z } from 'zod';
import { type CertificateKind, type FieldName, type FieldNameV1 } from './certificate.js';

// Millimetres on A4. The PDF uses these now; Phase 2 OCR reads the same boxes.
export const PAGE = { w: 210, h: 297 } as const;

export const RegionSchema = z.object({
  x: z.number().nonnegative(),
  y: z.number().nonnegative(),
  w: z.number().positive(),
  h: z.number().positive(),
});

export type Region = z.infer<typeof RegionSchema>;

const row = (y: number, h = 12): Region => ({ x: 70, y, w: 120, h });

// Positions for certificates issued before the specimen layout.
export const REGIONS_V1: Record<FieldNameV1, Region> = {
  certificateNo: row(42),
  holderName: row(56, 18),
  guardianName: row(76, 18),
  address: row(96, 32),
  issueDate: row(132),
};

// Value boxes on the specimen. The PDF renderer uses these same millimetres.
export const REGIONS: Record<FieldName, Region> = {
  certificateNo: { x: 46, y: 58, w: 78, h: 8 },
  issueDate: { x: 158, y: 58, w: 36, h: 8 },
  kind: { x: 58, y: 112, w: 96, h: 8 },
  holderName: { x: 58, y: 124, w: 96, h: 10 },
  guardianName: { x: 58, y: 138, w: 96, h: 10 },
  address: { x: 58, y: 152, w: 96, h: 18 },
  particular: { x: 58, y: 174, w: 96, h: 8 },
};

export function regionsFor(cv: number): Record<string, Region> {
  return cv === 1 ? REGIONS_V1 : REGIONS;
}

export const LABELS: Record<FieldName, string> = {
  certificateNo: 'Certificate No.',
  holderName: 'Name',
  guardianName: 'Father / guardian',
  address: 'Address',
  issueDate: 'Date of issue',
  kind: 'Certificate type',
  particular: 'Particular',
};

export const KIND_LABEL: Record<CertificateKind, string> = {
  income: 'Income certificate',
  domicile: 'Domicile certificate',
};

export function particularLabel(kind: string): string {
  return kind === 'income' ? 'Monthly income (Rs.)' : 'District';
}

export const CERTIFICATE_COPY: Record<
  CertificateKind,
  { office: string; title: string; signatory: string; intro: string }
> = {
  income: {
    office: 'Office of the Block Development Officer',
    title: 'Income Certificate',
    signatory: 'Block Development Officer',
    intro:
      'This is to certify that the monthly income, from all sources, of the person named below is the amount stated in this specimen.',
  },
  domicile: {
    office: 'Office of the Sub-Divisional Officer',
    title: 'Domicile Certificate',
    signatory: 'Sub-Divisional Officer',
    intro:
      'This is to certify that the person named below is a permanent resident of the address stated in this specimen.',
  },
};

const BELOW_TWENTY = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function underHundred(n: number): string {
  if (n < 20) return BELOW_TWENTY[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one ? `${TENS[ten]}-${BELOW_TWENTY[one]}` : TENS[ten];
}

function underThousand(n: number): string {
  if (n < 100) return underHundred(n);
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return rest ? `${BELOW_TWENTY[hundreds]} hundred ${underHundred(rest)}` : `${BELOW_TWENTY[hundreds]} hundred`;
}

export function rupeesInWords(amount: string): string {
  if (!/^[1-9]\d{0,6}$/.test(amount)) return '';
  const n = Number(amount);
  const lakh = Math.floor(n / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  const parts = [
    lakh ? `${underHundred(lakh)} lakh` : '',
    thousand ? `${underHundred(thousand)} thousand` : '',
    rest ? underThousand(rest) : '',
  ].filter(Boolean);
  const phrase = parts.join(' ').replace(/\b[a-z]/g, letter => letter.toUpperCase());
  return `Rupees ${phrase} Only`;
}
