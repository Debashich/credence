import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Fields } from '@credence/shared';
import { buildHtml, fontFace, renderPdf } from '../pdf/render.js';

const sampleFields: Fields = {
  kind: 'income',
  certificateNo: 'INC-2026-0001',
  holderName: 'শ্রেয়সী দত্ত',
  guardianName: 'রবীন্দ্রনাথ ভট্টাচার্য্য',
  address: 'ওয়ার্ড ৫, জলপাইগুড়ি, পশ্চিমবঙ্গ ৭৩৫১০১',
  particular: '7000',
  issueDate: '2026-11-28',
};

test('pdf: fontFace returns base64 encoded woff2 @font-face CSS', () => {
  const bengaliCss = fontFace('bengali');
  assert.ok(bengaliCss.includes("font-family:'cred-bengali'"));
  assert.ok(bengaliCss.includes('data:font/woff2;base64,'));

  const latinCss = fontFace('latin');
  assert.ok(latinCss.includes("font-family:'cred-latin'"));
  assert.ok(latinCss.includes('data:font/woff2;base64,'));
});

test('pdf: buildHtml generates HTML with embedded font, QR code and escaped fields', async () => {
  const fieldsWithSpecialChars: Fields = {
    ...sampleFields,
    holderName: 'Test & Name <with> "quotes"',
  };

  const html = await buildHtml(fieldsWithSpecialChars, 'test-qr-content', '/* font css */');

  assert.ok(html.includes('/* font css */'));
  assert.ok(html.includes('Income Certificate'));
  assert.ok(html.includes('Rupees Seven Thousand Only'));
  assert.ok(html.includes('data:image/png;base64,')); // QR data URL
  assert.ok(html.includes('Test &amp; Name &lt;with&gt; &quot;quotes&quot;'));
  assert.ok(!html.includes('Test & Name <with> "quotes"'));
  assert.ok(html.includes('Certificate No.'));
  assert.ok(html.includes('INC-2026-0001'));
});

test('pdf: renderPdf produces valid A4 PDF buffer', async () => {
  const pdfBuffer = await renderPdf(sampleFields, 'https://credence.local/verify?d=demo');

  assert.ok(Buffer.isBuffer(pdfBuffer));
  assert.ok(pdfBuffer.length > 5000, `Expected PDF buffer to be substantial, got ${pdfBuffer.length} bytes`);

  // Verify PDF magic header bytes %PDF-
  const header = pdfBuffer.subarray(0, 5).toString('ascii');
  assert.equal(header, '%PDF-');
});

test('pdf: renderPdf throws error when field text overflows/clips bounding box', async () => {
  const overflowingFields: Fields = {
    ...sampleFields,
    // holderName region height is 18mm with max-width 120mm; repeating long text will overflow
    holderName: 'খুবই দীর্ঘ একটি নাম যা কোনোভাবেই একটি লাইনে ধরবে না এবং সার্টিফিকেট বক্স উপচে পড়বে '.repeat(10),
  };

  await assert.rejects(
    async () => renderPdf(overflowingFields, 'qr-content'),
    (err: unknown) =>
      err instanceof Error && err.message === 'A field does not fit its box',
  );
});
