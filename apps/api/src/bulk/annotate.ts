import ExcelJS from 'exceljs';
import { db } from '../db.js';

export const COLUMNS = [
  'id',
  'application_number',
  'name',
  'parent_name',
  'date_of_birth',
  'document_reference',
  'document_type',
  'issuing_authority',
  'issue_date',
  'expiry_date',
  'location',
  'status',
] as const;

const COMPARED = [
  'application_number',
  'name',
  'parent_name',
  'date_of_birth',
  'document_reference',
  'document_type',
  'issuing_authority',
  'issue_date',
  'expiry_date',
  'location',
] as const;

type Compared = (typeof COMPARED)[number];

const ROW_CAP = 2000;

export class SheetError extends Error {}

type Stored = {
  applicationNumber: string;
  name: string;
  parentName: string;
  dateOfBirth: string;
  documentReference: string;
  documentType: string;
  issuingAuthority: string;
  issueDate: string;
  expiryDate: string;
  location: string;
};

const STORED_KEY: Record<Compared, keyof Stored> = {
  application_number: 'applicationNumber',
  name: 'name',
  parent_name: 'parentName',
  date_of_birth: 'dateOfBirth',
  document_reference: 'documentReference',
  document_type: 'documentType',
  issuing_authority: 'issuingAuthority',
  issue_date: 'issueDate',
  expiry_date: 'expiryDate',
  location: 'location',
};

function normalize(value: string) {
  return value.normalize('NFC').trim();
}

function formatExcelDate(value: Date) {
  // Date-only cells are UTC midnight. A local midnight would shift a day in IST.
  if (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  ) {
    return value.toISOString().slice(0, 10);
  }
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, '0');
  const d = String(value.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return '';
  if (value instanceof Date) return formatExcelDate(value);
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('result' in value) return cellText(value.result as ExcelJS.CellValue);
    if ('text' in value && value.text != null) return cellText(value.text as ExcelJS.CellValue);
  }
  return '';
}

function paint(cell: ExcelJS.Cell, verified: boolean) {
  // Loaded cells share one style object. Replacing it here keeps the colour
  // on this status cell instead of painting the rest of the row.
  const style = { ...(cell.style ?? {}) };
  delete style.fill;
  const font = { ...(cell.font ?? {}) };
  cell.value = verified ? 'VERIFIED' : 'NOT VERIFIED';
  cell.style = {
    ...style,
    font: {
      ...font,
      color: { argb: verified ? 'FF15803D' : 'FFDC2626' },
    },
  };
}

export async function annotateWorkbook(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  } catch {
    throw new SheetError('The file is not a valid spreadsheet');
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) throw new SheetError('The workbook has no worksheet');

  const header = new Map<string, number>();
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const key = normalize(cellText(cell.value)).toLowerCase();
    if (key) header.set(key, col);
  });

  for (const name of COLUMNS) {
    if (!header.has(name)) throw new SheetError(`Missing column: ${name}`);
  }

  const column = (name: string) => header.get(name)!;
  const rows: { index: number; id: string; values: Record<Compared, string> }[] = [];

  for (let index = 2; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);
    const id = normalize(cellText(row.getCell(column('id')).value));
    const values = {} as Record<Compared, string>;
    let filled = id.length > 0;
    for (const name of COMPARED) {
      const text = normalize(cellText(row.getCell(column(name)).value));
      values[name] = text;
      if (text) filled = true;
    }
    const status = normalize(cellText(row.getCell(column('status')).value));
    if (status) filled = true;
    if (!filled) continue;
    rows.push({ index, id, values });
  }

  if (rows.length === 0) throw new SheetError('The sheet has no data rows');
  if (rows.length > ROW_CAP) throw new SheetError(`The sheet has more than ${ROW_CAP} data rows`);

  const ids = [...new Set(rows.map((row) => row.id).filter(Boolean))];
  const stored = ids.length
    ? await db.candidate.findMany({ where: { id: { in: ids } } })
    : [];
  const byId = new Map(stored.map((row) => [row.id, row]));

  let verified = 0;
  let notVerified = 0;
  for (const row of rows) {
    const record = row.id ? byId.get(row.id) : undefined;
    const matches =
      record != null &&
      COMPARED.every((name) => normalize(record[STORED_KEY[name]]) === row.values[name]);
    paint(sheet.getRow(row.index).getCell(column('status')), matches);
    if (matches) verified += 1;
    else notVerified += 1;
  }

  const file = Buffer.from(await workbook.xlsx.writeBuffer());
  return { file, verified, notVerified };
}
