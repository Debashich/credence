import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareField, verdict } from '../compare.js';
import { readRegionText, type PdfTextItem } from '../pageText.js';
import { REGIONS, type Region } from '../template.js';

const PAGE_HEIGHT_PT = (297 * 72) / 25.4;

function at(str: string, box: Region): PdfTextItem {
  const pt = 72 / 25.4;
  const height = box.h * pt;
  const top = PAGE_HEIGHT_PT - box.y * pt;
  return {
    str,
    x: box.x * pt,
    y: top - height * 0.8,
    width: box.w * pt,
    height,
  };
}

test('text layer keeps value glyphs, drops labels, and joins wrapped lines', () => {
  const read = readRegionText(
    [
      at('Name', { x: 16, y: REGIONS.holderName.y, w: 30, h: 4 }),
      at('Rina Das', { x: 58, y: 125, w: 24, h: 5 }),
      at('Ward 5,', { x: 58, y: 153, w: 20, h: 4 }),
      at('Jalpaiguri', { x: 58, y: 158, w: 24, h: 4 }),
    ],
    REGIONS,
    PAGE_HEIGHT_PT,
  );

  assert.equal(read.holderName, 'Rina Das');
  assert.equal(read.address, 'Ward 5, Jalpaiguri');
  assert.equal(read.certificateNo, '');
});

test('income words line stays outside the amount box', () => {
  const read = readRegionText(
    [
      at('7000', { x: 58, y: 175, w: 12, h: 4 }),
      at('Rupees Seven Thousand Only', { x: 58, y: 183, w: 55, h: 3 }),
    ],
    REGIONS,
    PAGE_HEIGHT_PT,
  );

  assert.equal(read.particular, '7000');
});

test('printed certificate type matches the signed token, and a changed name is tampered', () => {
  assert.equal(compareField('income', 'Income', 100), 'MATCH');
  assert.equal(compareField('Rina Das', 'Rina Das', 100), 'MATCH');
  assert.equal(compareField('Rina Das', 'Rita Das', 100), 'MISMATCH');
  assert.equal(verdict(true, false, ['MATCH', 'MISMATCH']), 'TAMPERED');
});
