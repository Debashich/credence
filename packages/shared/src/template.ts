import { z } from 'zod';
import type { FieldName } from './certificate.js';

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

export const REGIONS: Record<FieldName, Region> = {
  certificateNo: row(42),
  holderName: row(56, 18),
  guardianName: row(76, 18),
  address: row(96, 32),
  issueDate: row(132),
};

export const LABELS: Record<FieldName, string> = {
  certificateNo: 'Certificate No.',
  holderName: 'Name',
  guardianName: 'Guardian',
  address: 'Address',
  issueDate: 'Date of issue',
};
