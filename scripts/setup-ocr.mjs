// Copies Tesseract files into the web app so OCR works offline.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const dirOf = (name) => dirname(require.resolve(`${name}/package.json`));
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'apps/web/public/ocr');
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });

const copy = (from, to) => {
  copyFileSync(from, to);
  console.log(`copied ${basename(to)}`);
};

copy(join(dirOf('tesseract.js'), 'dist/worker.min.js'), join(out, 'worker.min.js'));

const core = dirOf('tesseract.js-core');
for (const f of readdirSync(core)) {
  if (f.startsWith('tesseract-core') && f.includes('lstm')) {
    copy(join(core, f), join(out, 'core', f));
  }
}

for (const lang of ['eng', 'ben']) {
  const root = dirOf(`@tesseract.js-data/${lang}`);
  const found = readdirSync(root, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(`${lang}.traineddata.gz`));
  const pick = found.find((f) => f.includes('best_int')) ?? found[0];
  if (!pick) throw new Error(`No trained data found for ${lang}`);
  copy(join(root, pick), join(out, 'lang', `${lang}.traineddata.gz`));
}
