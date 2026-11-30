import { useRef, useState, type MouseEvent } from 'react';
import { warpPixels, type Pt } from '@credence/shared';

const ORDER = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
const OUT_W = 1654,
  OUT_H = 2339; // A4 at about 200 dpi

export function PageCapture({ onReady }: { onReady: (page: HTMLCanvasElement) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = useRef<ImageBitmap | null>(null);
  const [corners, setCorners] = useState<Pt[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  function draw(points: Pt[]) {
    const c = canvas.current!,
      ctx = c.getContext('2d')!;
    ctx.drawImage(photo.current!, 0, 0, c.width, c.height);
    ctx.fillStyle = '#e00';
    for (const [x, y] of points) {
      ctx.beginPath();
      ctx.arc(x, y, c.width / 100, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  async function pick(file?: File) {
    if (!file) return;
    setError('');
    setCorners([]);
    setLoaded(false);

    try {
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        const [{ getDocument, GlobalWorkerOptions }, workerUrl] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        GlobalWorkerOptions.workerSrc = workerUrl.default;
        const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
        try {
          const firstPage = await pdf.getPage(1);
          const viewport = firstPage.getViewport({ scale: 1 });
          const scale = Math.min(1, 2400 / Math.max(viewport.width, viewport.height));
          const renderedViewport = firstPage.getViewport({ scale });
          const rendered = document.createElement('canvas');
          rendered.width = Math.ceil(renderedViewport.width);
          rendered.height = Math.ceil(renderedViewport.height);
          await firstPage.render({
            canvasContext: rendered.getContext('2d')!,
            viewport: renderedViewport,
          }).promise;

          const page = Object.assign(document.createElement('canvas'), {
            width: OUT_W,
            height: OUT_H,
          });
          page.getContext('2d')!.drawImage(rendered, 0, 0, OUT_W, OUT_H);
          onReady(page);
        } finally {
          await pdf.destroy();
        }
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
    const c = canvas.current!,
      box = c.getBoundingClientRect();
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
    <div>
      <label>
        Photo or PDF of the whole page
        <input
          type="file"
          accept="image/*,.pdf,application/pdf"
          capture="environment"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
      </label>
      <p>For PDFs, the first page is read.</p>
      {loaded &&
        (corners.length < 4 ? (
          <p>Tap the {ORDER[corners.length]} corner of the paper.</p>
        ) : (
          <div className="actions">
            <button onClick={straighten}>Read page</button>
            <button
              onClick={() => {
                setCorners([]);
                draw([]);
              }}
            >
              Redo corners
            </button>
          </div>
        ))}
      <canvas ref={canvas} onClick={tap} hidden={!loaded} style={{ width: '100%' }} />
      {error && <p className="error">{error}</p>}
    </div>
  );
}
