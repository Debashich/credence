import fs from 'node:fs';
import path from 'node:path';
import express, { type ErrorRequestHandler } from 'express';
import { auth } from './auth/routes.js';
import { documents } from './documents/routes.js';
import { trust } from './revocation/routes.js';
import { proof } from './anchor/routes.js';
import { bulk } from './bulk/routes.js';
import { edistrict } from './mock/routes.js';
import { startTimestamping } from './timestamp/worker.js';
import { WorkflowError } from './documents/workflow.js';

// Auto-load .env if process.env variables are missing
if (!process.env.DATABASE_URL || !process.env.JWT_SECRET || !process.env.KEY_ENCRYPTION_KEY) {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const eq = trimmed.indexOf('=');
          if (eq > 0) {
            const key = trimmed.slice(0, eq).trim().replace(/^\uFEFF/, '');
            const val = trimmed.slice(eq + 1).trim();
            if (!process.env[key]) process.env[key] = val;
          }
        }
      }
    }
  } catch {
    // ignore
  }
}

for (const name of ['DATABASE_URL', 'JWT_SECRET', 'KEY_ENCRYPTION_KEY']) {
  if (!process.env[name]) throw new Error(`Missing ${name}`);
}

export const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof WorkflowError) return void res.status(409).json({ error: err.message });
  if (err?.type === 'entity.parse.failed') {
    return void res.status(400).json({ error: 'Invalid JSON' });
  }
  if (err?.type === 'entity.too.large') {
    return void res.status(413).json({ error: 'Upload is too large' });
  }
  console.error(err);
  res.status(500).json({ error: 'Server error' });
};

export const app = express();
app.use(express.json({ limit: '20kb' }));
app.use('/auth', auth);
app.use('/documents', documents);
app.use(trust);
app.use(proof);
app.use(bulk);
if (process.env.MOCK_EDISTRICT === '1') app.use('/mock/edistrict', edistrict);
app.use(onError);

const port = process.env.PORT || 3000;
// Only start listening if executed directly (e.g. npm run api)
const isMain = process.argv[1] && (
  process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js')
);
if (isMain && process.env.NODE_ENV !== 'test') {
  if (process.env.TSA_URL) startTimestamping();
  app.listen(port, () => console.log(`API on http://localhost:${port}`));
}
