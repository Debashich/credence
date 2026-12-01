import { readRegionText, type PdfTextItem, type Region } from '@credence/shared';

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

async function openPdf(file: File) {
  const [{ getDocument, GlobalWorkerOptions }, workerUrl] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl.default;
  return getDocument({ data: await file.arrayBuffer() }).promise;
}

/**
 * Renders the first page of a PDF file to an offscreen canvas, scaled so its
 * largest side does not exceed maxDimension pixels.
 */
export async function renderPdfFirstPage(
  file: File,
  maxDimension = 2400,
): Promise<HTMLCanvasElement> {
  const pdf = await openPdf(file);
  try {
    const firstPage = await pdf.getPage(1);
    const baseViewport = firstPage.getViewport({ scale: 1 });
    const scale = Math.min(4, maxDimension / Math.max(baseViewport.width, baseViewport.height));
    const viewport = firstPage.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    await firstPage.render({
      canvasContext: canvas.getContext('2d')!,
      viewport,
    }).promise;

    return canvas;
  } finally {
    await pdf.destroy();
  }
}

export async function readPdfRegions(
  file: File,
  regions: Record<string, Region>,
): Promise<Record<string, string>> {
  const pdf = await openPdf(file);
  try {
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();
    const items: PdfTextItem[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      items.push({
        str: item.str,
        x: item.transform[4],
        y: item.transform[5],
        width: item.width,
        height: item.height,
      });
    }
    return readRegionText(items, regions, page.getViewport({ scale: 1 }).height);
  } finally {
    await pdf.destroy();
  }
}

/** Millimetres from the top-left of the page. */
export interface PdfBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Renders one rectangle at a high scale. A full-page render shrinks a dense QR
 * until its modules blur; drawing only that rectangle keeps them sharp.
 */
export async function renderPdfRegion(file: File, box: PdfBox, scale = 8): Promise<HTMLCanvasElement> {
  const mm = 72 / 25.4;
  const pdf = await openPdf(file);
  try {
    const page = await pdf.getPage(1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(box.w * mm * scale));
    canvas.height = Math.max(1, Math.ceil(box.h * mm * scale));
    await page.render({
      canvasContext: canvas.getContext('2d')!,
      viewport: page.getViewport({ scale: 1 }),
      // Scale here, not on the viewport, so the QR image is sampled at this
      // resolution. The translation is in that same pixel space.
      transform: [scale, 0, 0, scale, -box.x * mm * scale, -box.y * mm * scale],
    }).promise;
    return canvas;
  } finally {
    await pdf.destroy();
  }
}
