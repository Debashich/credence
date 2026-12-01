export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

/**
 * Renders the first page of a PDF file to an offscreen canvas, scaled so its
 * largest side does not exceed maxDimension pixels.
 */
export async function renderPdfFirstPage(
  file: File,
  maxDimension = 2400,
): Promise<HTMLCanvasElement> {
  const [{ getDocument, GlobalWorkerOptions }, workerUrl] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl.default;

  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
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
