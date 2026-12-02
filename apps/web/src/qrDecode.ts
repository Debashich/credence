import { BrowserQRCodeReader } from '@zxing/browser';
import { DecodeHintType } from '@zxing/library';
import jsQR from 'jsqr';
import {
  renderPdfFirstPage,
  renderPdfRegion,
  type PdfBox,
} from './pdfPage';

export const PDF_QR_ZONES: PdfBox[] = [
  { x: 12, y: 190, w: 84, h: 84 },
  { x: 50, y: 160, w: 110, h: 110 },
];

export function createQrReader(): BrowserQRCodeReader {
  return new BrowserQRCodeReader(new Map([[DecodeHintType.TRY_HARDER, true]]));
}

function cropCanvas(
  src: HTMLCanvasElement,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): HTMLCanvasElement {
  const sx = Math.max(0, Math.floor(src.width * rx));
  const sy = Math.max(0, Math.floor(src.height * ry));
  const sw = Math.min(src.width - sx, Math.ceil(src.width * rw));
  const sh = Math.min(src.height - sy, Math.ceil(src.height * rh));
  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d')!.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

export function readQr(canvas: HTMLCanvasElement): string | undefined {
  const image = canvas
    .getContext('2d', { willReadFrequently: true })
    ?.getImageData(0, 0, canvas.width, canvas.height);
  if (!image) return;
  return jsQR(image.data, image.width, image.height, {
    inversionAttempts: 'dontInvert',
  })?.data;
}

export function decodeCanvasMultiPass(
  reader: BrowserQRCodeReader,
  canvas: HTMLCanvasElement,
): string {
  const candidates = [
    canvas,
    cropCanvas(canvas, 0.2, 0.5, 0.6, 0.45),
    cropCanvas(canvas, 0, 0.48, 1, 0.52),
  ];
  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      return reader.decodeFromCanvas(candidate).getText();
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  throw new Error('No QR code was found in the rendered page');
}

export async function decodePdfQr(file: File): Promise<string> {
  for (const zone of PDF_QR_ZONES) {
    const text = readQr(await renderPdfRegion(file, zone, 4));
    if (text) return text;
  }

  const pageCanvas = await renderPdfFirstPage(file, 3200);
  return readQr(pageCanvas) ?? decodeCanvasMultiPass(createQrReader(), pageCanvas);
}
