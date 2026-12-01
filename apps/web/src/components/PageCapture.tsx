import { useRef, useState, type MouseEvent } from 'react';
import { warpPixels, type Pt } from '@credence/shared';
import { isPdfFile, renderPdfFirstPage } from '../pdfPage';

const ORDER = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;
const OUT_W = 1654;
const OUT_H = 2339; // A4 at about 200 dpi

export function PageCapture({
  onReady,
}: {
  onReady: (page: HTMLCanvasElement, file?: File) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = useRef<ImageBitmap | null>(null);
  const [corners, setCorners] = useState<Pt[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');

  function draw(points: Pt[]) {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(photo.current!, 0, 0, c.width, c.height);
    ctx.fillStyle = '#e24b2c';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, c.width / 350);
    for (const [x, y] of points) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(6, c.width / 100), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  async function pick(file?: File) {
    if (!file) return;
    setError('');
    setCorners([]);
    setLoaded(false);
    setFileName(file.name);

    try {
      if (isPdfFile(file)) {
        const rendered = await renderPdfFirstPage(file, 2400);
        const page = Object.assign(document.createElement('canvas'), {
          width: OUT_W,
          height: OUT_H,
        });
        page.getContext('2d')!.drawImage(rendered, 0, 0, OUT_W, OUT_H);
        onReady(page, file);
        return;
      }

      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
      const c = canvas.current!;
      c.width = Math.round(bitmap.width * scale);
      c.height = Math.round(bitmap.height * scale);
      photo.current = bitmap;
      setLoaded(true);
      draw([]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function tap(e: MouseEvent<HTMLCanvasElement>) {
    if (corners.length >= 4) return;
    const c = canvas.current!;
    const box = c.getBoundingClientRect();
    const next: Pt[] = [
      ...corners,
      [
        ((e.clientX - box.left) * c.width) / box.width,
        ((e.clientY - box.top) * c.height) / box.height,
      ],
    ];
    setCorners(next);
    draw(next);
  }

  function straighten() {
    try {
      draw([]); // remove the dots before reading pixels
      const c = canvas.current!;
      const src = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      const pixels = warpPixels(src.data, c.width, c.height, corners, OUT_W, OUT_H);
      const page = Object.assign(document.createElement('canvas'), {
        width: OUT_W,
        height: OUT_H,
      });
      page.getContext('2d')!.putImageData(new ImageData(pixels, OUT_W, OUT_H), 0, 0);
      onReady(page);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="page-capture">
      <label className="upload-zone">
        <span className="upload-title">Upload printed page photo or certificate PDF</span>
        <span className="upload-hint">
          {fileName
            ? `Selected: ${fileName} — page 1 is inspected for PDFs.`
            : 'A PDF is read from its text, then by OCR if a field is missing. For a photo, tap the four corners of the paper.'}
        </span>
        <input
          type="file"
          accept="image/*,.pdf,application/pdf"
          capture="environment"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>

      {loaded && (
        <div className="corner-guide">
          <div className="corner-pills">
            {ORDER.map((label, idx) => {
              const state =
                idx < corners.length ? 'done' : idx === corners.length ? 'active' : 'pending';
              return (
                <span key={label} className={`corner-pill ${state}`}>
                  {idx + 1}. {label}
                </span>
              );
            })}
          </div>
          {corners.length < 4 ? (
            <p className="corner-prompt">
              Tap the <strong>{ORDER[corners.length]}</strong> corner of the certificate paper on
              the image below.
            </p>
          ) : (
            <div className="actions">
              <button type="button" className="btn solid" onClick={straighten}>
                Read page
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setCorners([]);
                  draw([]);
                }}
              >
                Redo corners
              </button>
            </div>
          )}
        </div>
      )}

      <canvas
        ref={canvas}
        onClick={tap}
        hidden={!loaded}
        className="capture-canvas"
      />

      {error && (
        <p className="verify-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
