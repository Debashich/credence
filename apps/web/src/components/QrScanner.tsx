import { useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import { DecodeHintType } from '@zxing/library';
import jsQR from 'jsqr';
import { isPdfFile, renderPdfFirstPage, renderPdfRegion, type PdfBox } from '../pdfPage';

// Specimen code, then the larger code used on earlier certificates. Each box
// includes the surrounding paper so the QR has a quiet zone.
const PDF_QR_ZONES: PdfBox[] = [
  // Covers the 58 mm code on certificates already issued, and the 76 mm code
  // issued from now on. The box stays inside the page border.
  { x: 12, y: 190, w: 84, h: 84 },
  { x: 50, y: 160, w: 110, h: 110 },
];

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

function readQr(canvas: HTMLCanvasElement): string | undefined {
  const image = canvas.getContext('2d', { willReadFrequently: true })
    ?.getImageData(0, 0, canvas.width, canvas.height);
  if (!image) return;
  return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data;
}

function decodeCanvasMultiPass(reader: BrowserQRCodeReader, canvas: HTMLCanvasElement): string {
  // Try full page first, then the lower half and Credence's A4 QR zone (55mm, 165mm, 100mm)
  const candidates: HTMLCanvasElement[] = [
    canvas,
    cropCanvas(canvas, 0.2, 0.5, 0.6, 0.45),
    cropCanvas(canvas, 0, 0.48, 1, 0.52),
  ];
  let lastErr: unknown;
  for (const candidate of candidates) {
    try {
      return reader.decodeFromCanvas(candidate).getText();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export function QrScanner({ onRead }: { onRead: (text: string, file?: File) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [rawText, setRawText] = useState('');

  async function pick(file?: File) {
    if (!file) return;
    setError('');
    setBusy(true);
    setFileName(file.name);

    try {
      const hints = new Map([[DecodeHintType.TRY_HARDER, true]]);
      const reader = new BrowserQRCodeReader(hints);
      if (isPdfFile(file)) {
        let decoded: string | undefined;
        for (const zone of PDF_QR_ZONES) {
          decoded = readQr(await renderPdfRegion(file, zone, 4));
          if (decoded) break;
        }
        if (!decoded) {
          const pageCanvas = await renderPdfFirstPage(file, 3200);
          decoded = readQr(pageCanvas) ?? decodeCanvasMultiPass(reader, pageCanvas);
        }
        onRead(decoded, file);
        return;
      }

      const url = URL.createObjectURL(file);
      try {
        const result = await reader.decodeFromImageUrl(url);
        onRead(result.getText());
      } catch {
        const bitmap = await createImageBitmap(file);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
          onRead(decodeCanvasMultiPass(reader, canvas));
        } finally {
          bitmap.close();
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      setError('No QR code could be decoded. Upload a sharper image or certificate PDF and try again.');
    } finally {
      setBusy(false);
    }
  }

  function submitPasted() {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setError('');
    onRead(trimmed);
  }

  return (
    <div className="qr-scanner">
      <label className="upload-zone">
        <span className="upload-title">
          {busy ? 'Decoding QR code…' : 'Upload QR photo or certificate PDF'}
        </span>
        <span className="upload-hint">
          {fileName ? `Selected: ${fileName}` : 'Supports PNG/JPG camera photos and issued PDF files.'}
        </span>
        <input
          type="file"
          accept="image/*,.pdf,application/pdf"
          capture="environment"
          disabled={busy}
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>

      <div className="qr-alt-bar">
        <button
          type="button"
          className="link-btn"
          onClick={() => setShowPaste((v) => !v)}
        >
          {showPaste ? 'Hide raw QR payload input' : 'Or paste raw QR payload'}
        </button>
      </div>

      {showPaste && (
        <div className="qr-paste-box">
          <textarea
            rows={3}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder='{"t":"credence","v":1,...}'
          />
          <button
            type="button"
            className="btn ghost"
            disabled={!rawText.trim() || busy}
            onClick={submitPasted}
          >
            Verify payload
          </button>
        </div>
      )}

      {error && (
        <p className="verify-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
