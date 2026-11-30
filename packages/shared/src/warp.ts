export type Pt = [number, number];

// Maps the unit square onto a quadrilateral given as TL, TR, BR, BL.
export function squareToQuad([p0, p1, p2, p3]: Pt[]) {
  const dx1 = p1[0] - p2[0],
    dx2 = p3[0] - p2[0],
    sx = p0[0] - p1[0] + p2[0] - p3[0];
  const dy1 = p1[1] - p2[1],
    dy2 = p3[1] - p2[1],
    sy = p0[1] - p1[1] + p2[1] - p3[1];
  const det = dx1 * dy2 - dx2 * dy1;
  if (!det) throw new Error('Corners are not a valid page shape');
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return (u: number, v: number): Pt => {
    const w = g * u + h * v + 1;
    return [
      ((p1[0] - p0[0] + g * p1[0]) * u + (p3[0] - p0[0] + h * p3[0]) * v + p0[0]) / w,
      ((p1[1] - p0[1] + g * p1[1]) * u + (p3[1] - p0[1] + h * p3[1]) * v + p0[1]) / w,
    ];
  };
}

// Straightens RGBA pixels into a w by h image (nearest-pixel sampling).
export function warpPixels(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  corners: Pt[],
  w: number,
  h: number,
) {
  const map = squareToQuad(corners);
  const out = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [fx, fy] = map(x / (w - 1), y / (h - 1));
      const sx = Math.round(fx),
        sy = Math.round(fy);
      if (sx < 0 || sy < 0 || sx >= srcW || sy >= srcH) continue;
      const i = (sy * srcW + sx) * 4,
        o = (y * w + x) * 4;
      out[o] = src[i];
      out[o + 1] = src[i + 1];
      out[o + 2] = src[i + 2];
    }
  }
  return out;
}
