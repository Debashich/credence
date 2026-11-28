import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer';
import QRCode from 'qrcode';
import { FIELD_NAMES, LABELS, REGIONS, type Fields } from '@credence/shared';

const require = createRequire(import.meta.url);

// Fonts ship with the app, so output does not depend on the server's fonts.
export function fontFace(subset: 'bengali' | 'latin'): string {
  const file = require.resolve(
    `@fontsource/noto-sans-bengali/files/noto-sans-bengali-${subset}-400-normal.woff2`,
  );
  const data = readFileSync(file).toString('base64');
  return `@font-face{font-family:'cred-${subset}';src:url(data:font/woff2;base64,${data})}`;
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function buildHtml(fields: Fields, qrText: string, fontCss: string) {
  const qr = await QRCode.toDataURL(qrText, { errorCorrectionLevel: 'M', margin: 4, width: 1200 });
  const rows = FIELD_NAMES.map((name) => {
    const r = REGIONS[name];
    return `<div style="position:absolute;left:20mm;top:${r.y}mm">${LABELS[name]}</div>
      <div class="value" style="left:${r.x}mm;top:${r.y}mm;width:${r.w}mm;height:${r.h}mm"
        >${esc(fields[name])}</div>`;
  }).join('');
  return `<!doctype html><meta charset="utf-8"><style>${fontCss}
    body{margin:0;font:13pt 'cred-latin','cred-bengali',sans-serif;line-height:1.5}
    h1{position:absolute;left:20mm;top:14mm;margin:0;font-size:20pt}
    .value{position:absolute;overflow:hidden;overflow-wrap:anywhere}
    img{position:absolute;left:55mm;top:165mm;width:100mm;height:100mm}</style>
    <h1>Residence Certificate (DEMO)</h1>${rows}<img src="${qr}">`;
}

export async function renderPdf(fields: Fields, qrText: string): Promise<Buffer> {
  const html = await buildHtml(fields, qrText, fontFace('latin') + fontFace('bengali'));
  const browser = await puppeteer.launch({
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate('document.fonts.ready.then(() => true)');
    // Refuse to issue a certificate with clipped text.
    const clipped = await page.evaluate(
      `[...document.querySelectorAll('.value')].some(e => e.scrollHeight > e.clientHeight + 1)`,
    );
    if (clipped) throw new Error('A field does not fit its box');
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true }));
  } finally {
    await browser.close();
  }
}
