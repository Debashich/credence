import { createWorker, PSM } from 'tesseract.js';
import { FIELD_NAMES, PAGE, REGIONS, type FieldName, type Region } from '@credence/shared';

export interface Reading {
  text: string;
  confidence: number;
  crop: string;
}

// Numbers and dates are read with English only, to avoid digit confusion.
const ENGLISH_ONLY = ['kind', 'certificateNo', 'issueDate', 'particular'];

const makeWorker = async (langs: string[]) => {
  const w = await createWorker(langs, 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/core',
    langPath: '/ocr/lang',
    workerBlobURL: false,
  });
  await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
  return w;
};

/**
 * Tight-crops around actual ink pixels, upscales to ~22-24 px/mm, adds a crisp
 * white quiet-zone border, and snaps off-white paper (#fffdf8) to pure white
 * so Tesseract LSTM does not confuse short Latin tokens (e.g. "ss", "xyz", "jkl").
 */
function prepareOcrCanvas(
  source: HTMLCanvasElement,
  regionHeightMm: number,
  sy: number,
): { canvas: HTMLCanvasElement; singleLine: boolean } {
  const srcCtx = source.getContext('2d')!;
  const srcImg = srcCtx.getImageData(0, 0, source.width, source.height);
  const sd = srcImg.data;

  let minX = source.width;
  let minY = source.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      const i = (y * source.width + x) * 4;
      const luma = 0.299 * sd[i] + 0.587 * sd[i + 1] + 0.114 * sd[i + 2];
      if (luma < 240) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const hasInk = maxX >= minX && maxY >= minY;
  const sx0 = hasInk ? Math.max(0, minX - 10) : 0;
  const sy0 = hasInk ? Math.max(0, minY - 10) : 0;
  const sw = hasInk ? Math.min(source.width - sx0, maxX - minX + 21) : source.width;
  const sh = hasInk ? Math.min(source.height - sy0, maxY - minY + 21) : source.height;

  const inkHeightMm = hasInk ? (maxY - minY + 1) / sy : regionHeightMm;
  const currentPxPerMm = source.height / (regionHeightMm + 2);
  const scale = Math.max(1, Math.min(4, 18 / currentPxPerMm));
  const pad = 28;

  const out = document.createElement('canvas');
  out.width = Math.round(sw * scale) + pad * 2;
  out.height = Math.round(sh * scale) + pad * 2;

  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx0, sy0, sw, sh, pad, pad, Math.round(sw * scale), Math.round(sh * scale));

  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = luma >= 238 ? 255 : Math.round(luma);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);

  return { canvas: out, singleLine: inkHeightMm <= 8 };
}

export async function readFields(
  page: HTMLCanvasElement,
  names: readonly string[] = FIELD_NAMES,
  regions: Record<string, Region> = REGIONS,
) {
  const english = await makeWorker(['eng']);
  const mixed = await makeWorker(['ben', 'eng']);
  const sx = page.width / PAGE.w;
  const sy = page.height / PAGE.h;
  const out = {} as Record<FieldName, Reading>;
  try {
    for (const name of names) {
      const r = regions[name];
      const crop = document.createElement('canvas');
      crop.width = Math.round((r.w + 2) * sx); // 1 mm margin on each side
      crop.height = Math.round((r.h + 2) * sy);
      crop
        .getContext('2d')!
        .drawImage(
          page,
          (r.x - 1) * sx,
          (r.y - 1) * sy,
          crop.width,
          crop.height,
          0,
          0,
          crop.width,
          crop.height,
        );

      const { canvas: ocrInput, singleLine } = prepareOcrCanvas(crop, r.h, sy);
      const psm = singleLine ? PSM.SINGLE_LINE : PSM.SINGLE_BLOCK;

      if (ENGLISH_ONLY.includes(name)) {
        await english.setParameters({ tessedit_pageseg_mode: psm });
        const { data } = await english.recognize(ocrInput);
        out[name as FieldName] = {
          text: data.text.trim(),
          confidence: data.confidence,
          crop: crop.toDataURL(),
        };
        continue;
      }

      await Promise.all([
        english.setParameters({ tessedit_pageseg_mode: psm }),
        mixed.setParameters({ tessedit_pageseg_mode: psm }),
      ]);
      const [engRes, benRes] = await Promise.all([
        english.recognize(ocrInput),
        mixed.recognize(ocrInput),
      ]);

      const engText = engRes.data.text.trim();
      const benText = benRes.data.text.trim();
      // Require actual Bengali letters (not stray Bengali digits ০০/১১ from Latin s/l)
      const hasBengaliLetters = /[\u0985-\u09B9\u09DC-\u09DF]/.test(benText);
      const pick =
        hasBengaliLetters && benRes.data.confidence >= 65
          ? benRes.data
          : engText
            ? engRes.data
            : benRes.data;

      out[name as FieldName] = {
        text: pick.text.trim(),
        confidence: pick.confidence,
        crop: crop.toDataURL(),
      };
    }
  } finally {
    await Promise.all([english.terminate(), mixed.terminate()]);
  }
  return out;
}
