
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'apps/web/package.json'));

const out = resolve(root, 'apps/web/public/ocr');

mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });

// Resolve the actual package root, not its entry-file directory.
function dirOf(name, resolver = require) {
  let current = dirname(resolver.resolve(name));
  const filesystemRoot = parse(current).root;

  while (current !== filesystemRoot) {
    const packageFile = join(current, 'package.json');

    if (existsSync(packageFile)) {
      const pkg = JSON.parse(readFileSync(packageFile, 'utf8'));

      if (pkg.name === name) {
        return current;
      }
    }

    current = dirname(current);
  }

  throw new Error(`Could not locate package root for ${name}`);
}

const copy = (from, to) => {
  if (!existsSync(from)) {
    throw new Error(`OCR asset not found: ${from}`);
  }

  copyFileSync(from, to);
  console.log(`copied ${basename(to)}`);
};

// Tesseract worker.
const tesseract = dirOf('tesseract.js');

copy(
  join(tesseract, 'dist/worker.min.js'),
  join(out, 'worker.min.js')
);

// Tesseract WASM cores (may be hoisted to root or nested under tesseract.js).
const core = dirOf(
  'tesseract.js-core',
  createRequire(join(tesseract, 'package.json'))
);

for (const file of readdirSync(core)) {
  if (file.startsWith('tesseract-core') && file.includes('lstm')) {
    copy(join(core, file), join(out, 'core', file));
  }
}

// English and Bengali trained data.
for (const lang of ['eng', 'ben']) {
  const dataRoot = dirOf(`@tesseract.js-data/${lang}`);

  const found = readdirSync(dataRoot, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(`${lang}.traineddata.gz`));

  const selected = found.find((file) => file.includes('best_int')) ?? found[0];

  if (!selected) {
    throw new Error(`No trained data found for ${lang}`);
  }

  copy(
    join(dataRoot, selected),
    join(out, 'lang', `${lang}.traineddata.gz`)
  );
}

console.log('OCR assets prepared successfully.');
