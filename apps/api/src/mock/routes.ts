import { Router } from 'express';
import { ZodError } from 'zod';
import { guard } from '../auth/guard.js';
import { createDocument } from '../documents/service.js';
import { toFields } from './adapter.js';

export const edistrict = Router();

// Creates a draft only. The normal four-role chain still applies.
edistrict.post('/applications', guard('drafter'), async (req, res) => {
  let fields: ReturnType<typeof toFields>;
  try {
    fields = toFields(req.body);
  } catch (error) {
    if (error instanceof ZodError) {
      return void res.status(400).json({ error: 'Invalid mock application' });
    }
    throw error;
  }
  res.status(201).json({
    source: 'MOCK',
    ...await createDocument(fields, res.locals.actor),
  });
});