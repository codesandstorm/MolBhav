/**
 * Image preparation before OCR, shared by the browser Worker and the Node tests: greyscale,
 * and inverted when the screenshot is mostly dark (a dark-mode chat), so every bubble is dark
 * text on a light background. The result is a binary PGM (P5), which tesseract reads
 * directly, so no image encoder is needed.
 */

/** RGBA or RGB pixels → one grey byte per pixel (Rec. 601 luma, integer maths) */
export const toGrey = (px: Uint8Array | Uint8ClampedArray, channels: 3 | 4): Uint8Array => {
  const n = Math.floor(px.length / channels);
  const out = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += channels)
    out[i] = (px[j]! * 299 + px[j + 1]! * 587 + px[j + 2]! * 114) / 1000;
  return out;
};

/** inverts in place when the mean is below mid-grey; returns whether it did */
export const lightBackground = (grey: Uint8Array): boolean => {
  let sum = 0;
  for (const g of grey) sum += g;
  if (sum / (grey.length || 1) >= 128) return false;
  for (let i = 0; i < grey.length; i++) grey[i] = 255 - grey[i]!;
  return true;
};

export const toPgm = (grey: Uint8Array, width: number, height: number): Uint8Array => {
  const head = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`);
  const out = new Uint8Array(head.length + grey.length);
  out.set(head);
  out.set(grey, head.length);
  return out;
};

/** images narrower than this are upscaled 2x: tesseract reads small UI text poorly */
export const UPSCALE_BELOW = 1000;

/** 2x bilinear upscale of a grey image (integer maths) */
export const upscale2 = (g: Uint8Array, w: number, h: number): Uint8Array => {
  const W = w * 2;
  const out = new Uint8Array(W * h * 2);
  for (let y = 0; y < h * 2; y++) {
    const sy = y >> 1;
    const ny = Math.min(h - 1, sy + (y & 1));
    for (let x = 0; x < W; x++) {
      const sx = x >> 1;
      const nx = Math.min(w - 1, sx + (x & 1));
      out[y * W + x] =
        (g[sy * w + sx]! + g[sy * w + nx]! + g[ny * w + sx]! + g[ny * w + nx]! + 2) >> 2;
    }
  }
  return out;
};

/** the image tesseract reads, and its size (box coordinates are in this size) */
export const prepare = (
  px: Uint8Array | Uint8ClampedArray,
  channels: 3 | 4,
  width: number,
  height: number,
): { pgm: Uint8Array; width: number; height: number } => {
  let g = toGrey(px, channels);
  lightBackground(g);
  let w = width;
  let h = height;
  if (w < UPSCALE_BELOW) {
    g = upscale2(g, w, h);
    w *= 2;
    h *= 2;
  }
  return { pgm: toPgm(g, w, h), width: w, height: h };
};
