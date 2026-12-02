import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { demoCandidates } from './demo-candidates-data.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const headers = [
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

function sqlLiteral(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

const columns = headers.slice(0, -1);
const values = demoCandidates
  .map((row) => `    (${columns.map((key) => sqlLiteral(row[key])).join(', ')})`)
  .join(',\n');
const updates = columns
  .filter((key) => key !== 'id')
  .map((key) => `    "${key}" = EXCLUDED."${key}"`)
  .join(',\n');

const sql = `-- Demo rows for bulk spreadsheet verification.
-- apps/web/public/demo-candidates.xlsx contains these same ${demoCandidates.length} people.
-- The status column in that workbook is left blank.
-- Safe to run again: these ids are replaced with these values.
-- Dates are calendar text (YYYY-MM-DD), matching the sample spreadsheet.

INSERT INTO "Candidate" (
${columns.map((key) => `    "${key}"`).join(',\n')}
) VALUES
${values}
ON CONFLICT ("id") DO UPDATE SET
${updates};
`;

fs.writeFileSync(path.join(root, 'scripts/demo-candidates.sql'), sql);

const book = new ExcelJS.Workbook();
const sheet = book.addWorksheet('Candidates');
const header = sheet.addRow([...headers]);
header.eachCell((cell) => {
  cell.font = { bold: true };
});
for (const candidate of demoCandidates) {
  const added = sheet.addRow([...columns.map((key) => candidate[key]), '']);
  added.eachCell((cell) => {
    cell.numFmt = '@';
  });
}
sheet.columns.forEach((column) => {
  column.width = 28;
});
sheet.getColumn(1).width = 14;
sheet.getColumn(12).width = 16;

const out = path.join(root, 'apps/web/public/demo-candidates.xlsx');
await book.xlsx.writeFile(out);
console.log(`Wrote ${demoCandidates.length} candidates to ${out}`);
