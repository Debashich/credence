import { namesForVersion } from './certificate.js';
import { PAGE, regionsFor } from './template.js';

// Returns % of dark ink pixels in zones that are supposed to be blank A4 margin/whitespace.
export function measureWhitespaceInk(
  rgba: Uint8ClampedArray, w: number, h: number,
  certificateVersion = 2,
): number {
  const fieldNames = namesForVersion(certificateVersion);
  if (!fieldNames) throw new Error(`Unsupported certificate version: ${certificateVersion}`);
  const regions = regionsFor(certificateVersion);
  const sx = w / PAGE.w, sy = h / PAGE.h;
  const boxes = [
    // Title zone (14mm..32mm) and QR zone (165mm..265mm) are excluded
    { x: 15 * sx, y: 10 * sy, w: 180 * sx, h: 25 * sy },
    { x: 50 * sx, y: 160 * sy, w: 110 * sx, h: 110 * sy },
    ...fieldNames.map(f => {
      const r = regions[f];
      return { x: 18 * sx, y: (r.y - 2) * sy, w: 175 * sx, h: (r.h + 4) * sy };
    }),
  ];

  const inAllowedBox = (px: number, py: number) =>
    boxes.some(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);

  let sampled = 0, dark = 0;
  // Sample every 4th pixel inside inner A4 safe margins (15mm..195mm)
  for (let y = Math.round(15 * sy); y < Math.round(280 * sy); y += 4) {
    for (let x = Math.round(15 * sx); x < Math.round(195 * sx); x += 4) {
      if (inAllowedBox(x, y)) continue;
      sampled++;
      const i = (y * w + x) * 4;
      const luma = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      if (luma < 140) dark++;
    }
  }
  return sampled ? Math.round((dark / sampled) * 1000) / 10 : 0;
}