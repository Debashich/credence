import express, { Router } from 'express';
import { annotateWorkbook, SheetError } from './annotate.js';

export const bulk = Router();

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

bulk.post(
  '/bulk/verify',
  express.raw({
    limit: '8mb',
    type: (req) => {
      const type = req.headers['content-type'] ?? '';
      return type.startsWith(XLSX) || type.startsWith('application/octet-stream');
    },
  }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return void res.status(400).json({ error: 'Upload an .xlsx file' });
    }
    try {
      const result = await annotateWorkbook(req.body);
      res.set('X-Verified-Count', String(result.verified));
      res.set('X-Not-Verified-Count', String(result.notVerified));
      res.set('Content-Disposition', 'attachment; filename="verified.xlsx"');
      res.type(XLSX).send(result.file);
    } catch (err) {
      if (err instanceof SheetError) return void res.status(400).json({ error: err.message });
      throw err;
    }
  },
);
