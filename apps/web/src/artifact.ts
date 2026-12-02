import { BrowserQRCodeReader } from '@zxing/browser';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  compareField,
  evaluateLineage,
  measureWhitespaceInk,
  namesForVersion,
  regionsFor,
  type Envelope,
  type FieldName,
  type FieldStatus,
  type LineageNode,
  type PaperCheck,
  type TrustBundle,
} from '@credence/shared';
import { readFields } from './ocr';
import type { Row } from './components/FieldDiff';
import { decodePdfQr } from './qrDecode';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const A4_W = 2480;
const A4_H = 3508; // 300 DPI A4 for crisp vector glyph rendering in OCR

export interface ExtractedArtifact {
  fileName: string;
  kind: 'pdf' | 'image' | 'json' | 'camera';
  qrText: string;
  pageCanvas?: HTMLCanvasElement; // Present for PDFs (auto-aligned A4) or warped camera photos
  previewUrl?: string;
}

export interface FullVerificationRun {
  env: Envelope | null;
  parseError: string | null;
  nodes: LineageNode[];
  fracturedAt: LineageNode['id'] | null;
  rows: Row[];
  whitespaceScore?: number;
  anchorChecked: boolean;
  ranAt: string;
}

// Renders page 1 of a PDF onto an A4-sized canvas and decodes its embedded QR
async function ingestPdf(file: File): Promise<ExtractedArtifact> {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  try {
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: A4_W / baseViewport.width });
    const canvas = document.createElement('canvas');
    canvas.width = A4_W;
    canvas.height = Math.round(viewport.height) || A4_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create a canvas to render the PDF page');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const qrText = await decodePdfQr(file);
    const dataUrl = canvas.toDataURL('image/png');

    return {
      fileName: file.name,
      kind: 'pdf',
      qrText,
      pageCanvas: canvas,
      previewUrl: dataUrl,
    };
  } finally {
    await pdf.destroy();
  }
}

async function ingestImage(file: File): Promise<ExtractedArtifact> {
  const url = URL.createObjectURL(file);
  try {
    const decoded = await new BrowserQRCodeReader().decodeFromImageUrl(url);
    return {
      fileName: file.name,
      kind: 'image',
      qrText: decoded.getText(),
      previewUrl: URL.createObjectURL(file),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function extractArtifactFromFile(file: File): Promise<ExtractedArtifact> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return ingestPdf(file);
  }
  if (lower.endsWith('.json') || file.type === 'application/json') {
    return { fileName: file.name, kind: 'json', qrText: await file.text() };
  }
  return ingestImage(file);
}

// Executes the complete real verification pipeline: Crypto Lineage + Live Anchor + OCR + Ink Grid
export async function runFullVerification(
  qrText: string,
  trust: TrustBundle,
  pageCanvas?: HTMLCanvasElement,
): Promise<FullVerificationRun> {
  const ranAt = new Date().toLocaleTimeString();
  let env: Envelope;
  try {
    env = JSON.parse(qrText) as Envelope;
    if (env.t !== 'credence' || !Array.isArray(env.f) || !Array.isArray(env.s)) {
      throw new Error('Not a valid Credence QR envelope');
    }
  } catch (err) {
    return {
      env: null,
      parseError: (err as Error).message || 'Invalid JSON in QR payload',
      nodes: [],
      fracturedAt: 'merkle',
      rows: [],
      anchorChecked: false,
      ranAt,
    };
  }
  const fieldNames = namesForVersion(env.cv);
  if (!fieldNames) throw new Error(`Unsupported certificate version: ${env.cv}`);

  // Optional live anchor proof check if API is reachable
  let anchorInfo: { confirmed: boolean; ref: string; anchorType: string } | undefined;
  let anchorChecked = false;
  try {
    const token = sessionStorage.getItem('token');
    if (token) {
      const res = await fetch(`/proof/${env.d}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const p = (await res.json()) as { anchorType: string; issued: string };
        anchorChecked = true;
        anchorInfo = {
          anchorType: p.anchorType,
          confirmed: !p.issued.includes('CHANGED') && !p.issued.includes('could not'),
          ref: p.issued,
        };
      }
    }
  } catch {
    // Offline mode: evaluateLineage falls back cleanly to signed TrustBundle check
  }

  // Physical ink + whitespace check when a warped A4 page or rendered PDF is available
  let rows: Row[] = [];
  let paperCheck: PaperCheck | undefined;
  let whitespaceScore: number | undefined;

  if (pageCanvas) {
    const readings = await readFields(pageCanvas, fieldNames, regionsFor(env.cv));
    const statuses: Partial<Record<FieldName, FieldStatus>> = {};
    const ocrValues: Partial<Record<FieldName, string>> = {};

    rows = fieldNames.map((name, i) => {
      const signed = env.f[i] ?? '';
      const r = readings[name];
      const status = compareField(signed, r.text, r.confidence);
      statuses[name] = status;
      ocrValues[name] = r.text;
      return {
        name,
        signed,
        read: r.text,
        confidence: r.confidence,
        crop: r.crop,
        status,
      };
    });

    const ctx = pageCanvas.getContext('2d')!;
    const imgData = ctx.getImageData(0, 0, pageCanvas.width, pageCanvas.height);
    whitespaceScore = measureWhitespaceInk(
      imgData.data,
      pageCanvas.width,
      pageCanvas.height,
      env.cv,
    );
    paperCheck = { statuses, ocrValues, whitespaceAnomalyScore: whitespaceScore };
  }

  const { nodes, fracturedAt } = await evaluateLineage(
    env,
    trust.keys,
    trust.revoked,
    anchorInfo,
    paperCheck,
  );

  return {
    env,
    parseError: null,
    nodes,
    fracturedAt,
    rows,
    whitespaceScore,
    anchorChecked,
    ranAt,
  };
}