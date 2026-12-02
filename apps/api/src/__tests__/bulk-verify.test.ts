import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
import { createServer, type Server } from 'node:http';
import express from 'express';
import ExcelJS from 'exceljs';
import { db } from '../db.js';
import { onError } from '../index.js';
import { bulk } from '../bulk/routes.js';
import { COLUMNS } from '../bulk/annotate.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const stored = {
  id: 'bulk-test-1',
  applicationNumber: 'APP-1',
  name: 'Rina Das',
  parentName: 'Amal Das',
  dateOfBirth: '1998-04-12',
  documentReference: 'INC-1',
  documentType: 'income',
  issuingAuthority: 'Office of the Block Development Officer',
  issueDate: '2026-01-15',
  expiryDate: '2027-01-14',
  location: 'Siliguri',
};

let server: Server;
let baseUrl: string;

function row(values: Record<string, ExcelJS.CellValue>) {
  return COLUMNS.map((name) => values[name] ?? '');
}

async function workbook(rows: ExcelJS.CellValue[][], headers: readonly string[] = COLUMNS) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Candidates');
  sheet.addRow([...headers]);
  for (const line of rows) sheet.addRow(line);
  return Buffer.from(await book.xlsx.writeBuffer());
}

function postSheet(body: Buffer) {
  return fetch(`${baseUrl}/bulk/verify`, {
    method: 'POST',
    headers: { 'Content-Type': XLSX },
    body: new Uint8Array(body),
  });
}

before(async () => {
  const app = express();
  app.use(express.json({ limit: '20kb' }));
  app.use(bulk);
  app.use(onError);

  await new Promise<void>((resolve) => {
    server = createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        baseUrl = `http://127.0.0.1:${address.port}`;
      }
      resolve();
    });
  });

  await db.candidate.upsert({
    where: { id: stored.id },
    create: stored,
    update: stored,
  });
});

after(async () => {
  await db.candidate.deleteMany({ where: { id: stored.id } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.$disconnect();
});

test('bulk verify paints status from a full field match', async () => {
  const exact = row({
    id: stored.id,
    application_number: stored.applicationNumber,
    name: stored.name,
    parent_name: stored.parentName,
    date_of_birth: stored.dateOfBirth,
    document_reference: stored.documentReference,
    document_type: stored.documentType,
    issuing_authority: stored.issuingAuthority,
    issue_date: new Date(Date.UTC(2026, 0, 15)),
    expiry_date: stored.expiryDate,
    location: ` ${stored.location} `,
    status: '',
  });
  const mismatch = row({
    ...Object.fromEntries(COLUMNS.map((name, i) => [name, exact[i]])),
    name: 'Rita Das',
  });
  const missing = row({
    ...Object.fromEntries(COLUMNS.map((name, i) => [name, exact[i]])),
    id: 'bulk-test-missing',
    name: 'Nobody',
  });

  const res = await postSheet(await workbook([exact, mismatch, missing]));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-verified-count'), '1');
  assert.equal(res.headers.get('x-not-verified-count'), '2');

  const book = new ExcelJS.Workbook();
  const bytes = Buffer.from(await res.arrayBuffer());
  await book.xlsx.load(bytes as unknown as Parameters<typeof book.xlsx.load>[0]);
  const sheet = book.worksheets[0];
  const statusAt = (line: number) => sheet.getRow(line).getCell(COLUMNS.indexOf('status') + 1);

  const ok = statusAt(2);
  assert.equal(ok.value, 'VERIFIED');
  assert.equal(ok.font?.color?.argb, 'FF15803D');
  assert.notEqual(ok.fill?.pattern, 'solid');

  const changed = statusAt(3);
  assert.equal(changed.value, 'NOT VERIFIED');
  assert.equal(changed.font?.color?.argb, 'FFDC2626');
  assert.notEqual(changed.fill?.pattern, 'solid');
  const mismatchedName = sheet.getRow(3).getCell(COLUMNS.indexOf('name') + 1);
  assert.equal(mismatchedName.value, 'Rita Das');
  assert.notEqual(mismatchedName.font?.color?.argb, 'FFDC2626');
  assert.notEqual(mismatchedName.font?.color?.argb, 'FF15803D');

  assert.equal(statusAt(4).value, 'NOT VERIFIED');
  const keptName = sheet.getRow(2).getCell(COLUMNS.indexOf('name') + 1);
  assert.equal(keptName.value, 'Rina Das');
  assert.notEqual(keptName.font?.color?.argb, 'FF15803D');
  assert.notEqual(keptName.font?.color?.argb, 'FFDC2626');
});

test('bulk verify rejects a sheet missing id or status', async () => {
  const withoutId = await workbook(
    [['APP-1', 'Rina Das']],
    COLUMNS.filter((name) => name !== 'id'),
  );
  const missingId = await postSheet(withoutId);
  assert.equal(missingId.status, 400);
  assert.equal(((await missingId.json()) as { error: string }).error, 'Missing column: id');

  const withoutStatus = await workbook(
    [['bulk-test-1']],
    COLUMNS.filter((name) => name !== 'status'),
  );
  const missingStatus = await postSheet(withoutStatus);
  assert.equal(missingStatus.status, 400);
  assert.equal(((await missingStatus.json()) as { error: string }).error, 'Missing column: status');
});
