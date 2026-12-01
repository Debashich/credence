import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer';
import QRCode from 'qrcode';
import {
  CERTIFICATE_COPY,
  LABELS,
  REGIONS,
  particularLabel,
  rupeesInWords,
  type Fields,
  type Region,
} from '@credence/shared';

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

function box(region: Region, text: string) {
  return `<div class="value" style="left:${region.x}mm;top:${region.y}mm;width:${region.w}mm;height:${region.h}mm">${esc(text)}</div>`;
}

function labelAt(x: number, y: number, text: string) {
  return `<div class="label" style="left:${x}mm;top:${y}mm">${esc(text)}</div>`;
}

function shownKind(kind: Fields['kind']) {
  return kind === 'income' ? 'Income' : 'Domicile';
}

export async function buildHtml(fields: Fields, qrText: string, fontCss: string) {
  const copy = CERTIFICATE_COPY[fields.kind];
  const qr = await QRCode.toDataURL(qrText, { errorCorrectionLevel: 'M', margin: 4, scale: 6 });
  const words = fields.kind === 'income' ? rupeesInWords(fields.particular) : '';
  const initials = fields.holderName
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0] ?? '')
    .join('')
    .toUpperCase();

  return `<!doctype html><meta charset="utf-8"><style>${fontCss}
    *{box-sizing:border-box}
    @page{size:A4;margin:0}
    html,body{width:210mm;height:297mm;overflow:hidden}
    body{margin:0;background:#fffdf8;color:#1c2430;font:11pt 'cred-latin','cred-bengali',sans-serif}
    .sheet{position:absolute;inset:8mm;border:2.2pt solid #1c2430}
    .sheet:before{content:'';position:absolute;inset:1.6mm;border:0.6pt solid #8a1e2b}
    .seal{position:absolute;left:92mm;top:12mm;width:18mm;height:18mm;border:1.4pt solid #1c2430;border-radius:50%}
    .seal i{position:absolute;inset:1.1mm;border:0.5pt solid #8a1e2b;border-radius:50%}
    .seal b{position:absolute;inset:0;text-align:center;line-height:18mm;font-size:6.2pt;letter-spacing:0.14em}
    .center{position:absolute;left:0;right:0;text-align:center}
    .kicker{top:32mm;font-size:8pt;letter-spacing:0.28em}
    .office{top:38mm;font-size:12.5pt;letter-spacing:0.04em}
    .place{top:45mm;font-size:10pt}
    .rule{position:absolute;left:18mm;right:18mm;top:52mm;border-top:0.6pt solid #1c2430}
    .title{position:absolute;top:78mm;left:16mm;right:52mm;text-align:center;font-size:16pt;letter-spacing:0.16em;text-decoration:underline;text-underline-offset:2mm}
    .intro{position:absolute;left:16mm;top:90mm;width:132mm;font-size:10pt;line-height:1.45}
    .photo{position:absolute;left:158mm;top:74mm;width:32mm;height:38mm;border:0.8pt solid #1c2430;text-align:center}
    .photo strong{display:block;margin-top:11mm;font-size:14pt;letter-spacing:0.08em}
    .photo span{display:block;margin-top:1mm;font-size:6.5pt;letter-spacing:0.16em}
    .label{position:absolute;font-size:9pt;color:#3d4654}
    .value{position:absolute;overflow:hidden;font-size:11pt;line-height:1.25}
    .words{position:absolute;left:58mm;top:183mm;width:96mm;font-size:9pt}
    .qr{position:absolute;left:16mm;top:196mm;width:76mm;height:76mm}
    .sign{position:absolute;right:16mm;top:214mm;width:78mm;text-align:right}
    .sign .ok{font-size:9pt;letter-spacing:0.12em}
    .sign .role{margin-top:8mm;font-size:11pt}
    .sign .note{margin-top:1mm;font-size:8pt;color:#3d4654}
    .foot{position:absolute;left:12mm;right:12mm;bottom:12mm;border-top:0.8pt solid #1c2430;padding-top:2mm;font-size:8pt;line-height:1.35}
    </style>
    <div class="sheet"></div>
    <div class="seal"><i></i><b>DEMO</b></div>
    <div class="center kicker">CREDENCE SPECIMEN</div>
    <div class="center office">${esc(copy.office)}</div>
    <div class="center place">Demonstration office</div>
    <div class="rule"></div>
    ${labelAt(16, 58, 'Certificate No.')}
    ${box(REGIONS.certificateNo, fields.certificateNo)}
    ${labelAt(142, 58, 'Date')}
    ${box(REGIONS.issueDate, fields.issueDate)}
    <div class="title">${esc(copy.title)}</div>
    <p class="intro">${esc(copy.intro)}</p>
    <div class="photo"><strong>${esc(initials || '—')}</strong><span>PHOTO</span></div>
    ${labelAt(16, REGIONS.kind.y, LABELS.kind)}
    ${box(REGIONS.kind, shownKind(fields.kind))}
    ${labelAt(16, REGIONS.holderName.y, LABELS.holderName)}
    ${box(REGIONS.holderName, fields.holderName)}
    ${labelAt(16, REGIONS.guardianName.y, LABELS.guardianName)}
    ${box(REGIONS.guardianName, fields.guardianName)}
    ${labelAt(16, REGIONS.address.y, LABELS.address)}
    ${box(REGIONS.address, fields.address)}
    ${labelAt(16, REGIONS.particular.y, particularLabel(fields.kind))}
    ${box(REGIONS.particular, fields.particular)}
    ${words ? `<div class="words">${esc(words)}</div>` : ''}
    <img class="qr" src="${qr}" alt="">
    <div class="sign">
      <div class="ok">SIGNED THROUGH CREDENCE</div>
      <div class="role">${esc(copy.signatory)}</div>
      <div class="note">Demonstration office</div>
      <div class="note">Specimen — not a government document</div>
    </div>
    <div class="foot">This sheet is a Credence demonstration specimen. It is not issued by a government office. The QR code carries the signed record used to check these particulars.</div>`;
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
