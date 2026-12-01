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

export async function readFields(
  page: HTMLCanvasElement,
  names: readonly string[] = FIELD_NAMES,
  regions: Record<string, Region> = REGIONS,
) {
  const english = await makeWorker(['eng']);
  const mixed = await makeWorker(['ben', 'eng']);
  const sx = page.width / PAGE.w,
    sy = page.height / PAGE.h;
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
      const worker = ENGLISH_ONLY.includes(name) ? english : mixed;
      const { data } = await worker.recognize(crop);
      out[name as FieldName] = {
        text: data.text.trim(),
        confidence: data.confidence,
        crop: crop.toDataURL(),
      };
    }
  } finally {
    await Promise.all([english.terminate(), mixed.terminate()]);
  }
  return out;
}
