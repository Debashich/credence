import type { Fields } from '@credence/shared';

// Foundational renderer interface. Full Puppeteer & font embedding implemented in AG 7 (Section 8).
export async function renderPdf(fields: Fields, qrText: string): Promise<Buffer> {
  return Buffer.from(`%PDF-1.4 demo certificate ${fields.certificateNo}`);
}
