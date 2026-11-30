import { useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';

export function QrScanner({ onRead }: { onRead: (text: string) => void }) {
  const [error, setError] = useState('');

  async function pick(file?: File) {
    if (!file) return;
    setError('');
    const url = URL.createObjectURL(file);
    try {
      const result = await new BrowserQRCodeReader().decodeFromImageUrl(url);
      onRead(result.getText());
    } catch {
      setError('No QR found. Fill the frame with the QR and try again.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <div>
      <label>
        Photo of the QR code
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
