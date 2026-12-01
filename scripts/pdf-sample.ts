// Renders a Bengali sample for the print-and-scan test. No database needed.
import { writeFileSync } from 'node:fs';
import { estimateQrBytes, type Fields } from '@credence/shared';
import { renderPdf } from '../apps/api/src/pdf/render.js';

const fields: Fields = {
  kind: 'income',
  certificateNo: 'INC-2026-0001',
  holderName: 'শ্রেয়সী দত্ত',
  guardianName: 'রবীন্দ্রনাথ ভট্টাচার্য্য',
  address: 'ওয়ার্ড ৫, জলপাইগুড়ি, পশ্চিমবঙ্গ ৭৩৫১০১',
  particular: '7000',
  issueDate: '2026-11-28',
};

// Lowercase forces byte mode, so the sample is as dense as a real QR.
const filler = 'a'.repeat(estimateQrBytes(fields));
writeFileSync('sample.pdf', await renderPdf(fields, filler));
console.log(`sample.pdf written. QR payload: ${filler.length} bytes`);
