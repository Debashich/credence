import { Router } from 'express';
import { z } from 'zod';
import { CertificateFields } from '@credence/shared';
import { db } from '../db.js';
import { guard } from '../auth/guard.js';
import { advance, createDocument, reject } from './service.js';
import { STEPS, type Action } from './workflow.js';

export const documents = Router();

const Id = z.string().uuid();
const Empty = z.object({}).strict();
const summary = { id: true, status: true, fields: true, createdAt: true } as const;

documents.param('id', (_req, res, next, id) => {
  Id.safeParse(id).success ? next() : void res.status(400).json({ error: 'Bad document id' });
});

documents.post('/', guard('drafter'), async (req, res) => {
  const body = CertificateFields.safeParse(req.body);
  if (!body.success) {
    const error = body.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
    return void res.status(400).json({ error });
  }
  res.status(201).json(await createDocument(body.data, res.locals.actor));
});

documents.get('/', guard(), async (_req, res) => {
  res.json(await db.document.findMany({ select: summary, orderBy: { createdAt: 'desc' } }));
});

documents.get('/:id', guard(), async (req, res) => {
  const d = await db.document.findUnique({
    where: { id: String(req.params.id) },
    select: {
      ...summary,
      signatures: {
        select: {
          id: true,
          role: true,
          signerId: true,
          keyId: true,
          signedAt: true,
          voidedAt: true,
        },
        orderBy: { signedAt: 'asc' },
      },
    },
  });
  d ? res.json(d) : res.status(404).json({ error: 'Not found' });
});

documents.get('/:id/pdf', guard(), async (req, res) => {
  const d = await db.document.findUnique({
    where: { id: String(req.params.id) },
    select: { pdf: true },
  });
  if (!d?.pdf) return void res.status(404).json({ error: 'Not issued' });
  res.type('application/pdf').send(Buffer.from(d.pdf));
});

const emptyBody = (body: unknown) => Empty.safeParse(body ?? {}).success;

for (const action of Object.keys(STEPS) as Action[]) {
  documents.post(`/:id/${action}`, guard(STEPS[action].role), async (req, res) => {
    if (!emptyBody(req.body)) return void res.status(400).json({ error: 'No body expected' });
    res.json(await advance(String(req.params.id), action, res.locals.actor));
  });
}

documents.post('/:id/reject', guard('reviewer', 'approver', 'issuer'), async (req, res) => {
  if (!emptyBody(req.body)) return void res.status(400).json({ error: 'No body expected' });
  res.json(await reject(String(req.params.id), res.locals.actor));
});
