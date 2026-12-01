import type { Region } from './template.js';

const PT_PER_MM = 72 / 25.4;
const SLACK_MM = 1;
// The income words line is drawn 1 mm under the amount box and is not a region.
const OPEN_EDGE_MM = 0.4;

export interface PdfTextItem {
  str: string;
  /** Baseline origin, PDF points, page origin at the bottom-left. */
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function glyphBox(item: PdfTextItem, pageHeightPt: number): Box {
  const height = Math.max(item.height, 0);
  const topPt = item.y + height * 0.8;
  const bottomPt = item.y - height * 0.2;
  return {
    left: item.x / PT_PER_MM,
    right: (item.x + Math.max(item.width, 0)) / PT_PER_MM,
    top: (pageHeightPt - topPt) / PT_PER_MM,
    bottom: (pageHeightPt - bottomPt) / PT_PER_MM,
  };
}

function overlaps(item: Box, region: Region): number {
  const width = Math.min(item.right, region.x + region.w) - Math.max(item.left, region.x);
  const height = Math.min(item.bottom, region.y + region.h) - Math.max(item.top, region.y);
  return width > 0 && height > 0 ? width * height : 0;
}

// Slack catches a baseline that sits slightly off the box, and stops at the
// midpoint before a neighbouring box so one row cannot absorb the next.
function expand(region: Region, all: Region[]): Region {
  let top = region.y - SLACK_MM;
  let bottom = region.y + region.h + SLACK_MM;
  const left = region.x - SLACK_MM;
  const right = region.x + region.w + SLACK_MM;
  let hasBelow = false;
  for (const other of all) {
    if (other === region) continue;
    const otherRight = other.x + other.w;
    const otherBottom = other.y + other.h;
    if (other.x >= right || otherRight <= left) continue;
    if (other.y >= region.y + region.h) {
      hasBelow = true;
      bottom = Math.min(bottom, (region.y + region.h + other.y) / 2);
    } else if (otherBottom <= region.y) {
      top = Math.max(top, (otherBottom + region.y) / 2);
    }
  }
  if (!hasBelow) bottom = Math.min(bottom, region.y + region.h + OPEN_EDGE_MM);
  return { x: left, y: top, w: right - left, h: Math.max(0, bottom - top) };
}

function joinLine(items: { str: string; box: Box }[]): string {
  const sorted = [...items].sort(
    (a, b) => a.box.top - b.box.top || a.box.left - b.box.left,
  );
  let text = '';
  let previous: { str: string; box: Box } | undefined;
  for (const item of sorted) {
    if (previous) {
      const previousMid = (previous.box.top + previous.box.bottom) / 2;
      const itemMid = (item.box.top + item.box.bottom) / 2;
      const gap = item.box.left - previous.box.right;
      if (Math.abs(itemMid - previousMid) > 1.5 || gap > 0.35) text += ' ';
    }
    text += item.str;
    previous = item;
  }
  return text.replace(/\s+/g, ' ').trim();
}

export function readRegionText(
  items: PdfTextItem[],
  regions: Record<string, Region>,
  pageHeightPt: number,
): Record<string, string> {
  const entries = Object.entries(regions);
  const expanded = new Map(entries.map(([name, region]) => [name, expand(region, entries.map(([, value]) => value))]));
  const grouped = new Map<string, { str: string; box: Box }[]>();
  for (const name of Object.keys(regions)) grouped.set(name, []);

  for (const item of items) {
    if (!item.str.trim()) continue;
    const box = glyphBox(item, pageHeightPt);
    const center = (box.left + box.right) / 2;
    let best: { name: string; area: number } | undefined;
    for (const [name, region] of entries) {
      if (center < region.x) continue;
      const area = overlaps(box, expanded.get(name)!);
      if (area > 0 && (!best || area > best.area)) best = { name, area };
    }
    if (best) grouped.get(best.name)!.push({ str: item.str, box });
  }

  return Object.fromEntries(
    [...grouped].map(([name, glyphs]) => [name, joinLine(glyphs)]),
  );
}
