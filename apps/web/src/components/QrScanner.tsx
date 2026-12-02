import { useState } from 'react';
import { isPdfFile } from '../pdfPage';
import { createQrReader, decodeCanvasMultiPass, decodePdfQr } from '../qrDecode';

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
      if (isPdfFile(file)) {
        onRead(await decodePdfQr(file), file);
        return;
      }

      const reader = createQrReader();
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
