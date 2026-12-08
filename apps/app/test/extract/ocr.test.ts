// @vitest-environment node
/**
 * OCR in Node with the app's own tesseract.js build, language data, preprocessing and layout
 * code, on a small fast set of the synthetic screenshots. The full measurement over every
 * fixture is `npm run ocr:eval -w apps/app`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURES, ocrEngine, readShot, score, truth } from '../../scripts/ocr-eval.ts';
import { decodePng } from '../../scripts/png.ts';
import { prepare } from '../../src/extract/preprocess.ts';

const FAST = ['chat-01-lakh-commas', 'chat-02-k-hinglish', 'chat-08-big-lakh-1x'];
const fixtures = truth().fixtures.filter((f) => FAST.includes(f.id));

let w: Awaited<ReturnType<typeof ocrEngine>>;
beforeAll(async () => {
  w = await ocrEngine();
}, 60_000);
afterAll(async () => {
  await w?.terminate();
});

describe('OCR on synthetic screenshots', () => {
  it('phone-resolution chats (light and dark) are read exactly, with senders', async () => {
    for (const f of fixtures.filter((x) => !x.id.endsWith('-1x'))) {
      const t = await readShot(w, f.file);
      const s = score(t, f);
      expect(s.amountsExact, f.id).toBe(s.amounts);
      expect(s.sendersRight, f.id).toBe(s.bubbles);
      expect(t.messages.every((m) => m.source === 'screenshot' && m.ocrConfidence! > 0)).toBe(true);
    }
  }, 60_000);

  it('every amount read wrong is flagged as low OCR confidence', async () => {
    const f = fixtures.find((x) => x.id.endsWith('-1x'))!;
    const t = await readShot(w, f.file);
    expect(t.messages).toHaveLength(f.messages.length);
    t.messages.forEach((m, i) =>
      m.amounts.forEach((a, j) => {
        if (a.rupees !== f.messages[i]!.amounts[j])
          expect(a.ocrLow, `${f.id} m${i} a${j}`).toBe(true);
      }),
    );
  }, 60_000);

  it('dark screenshots are inverted to dark-on-light, small ones upscaled', () => {
    const png = decodePng(readFileSync(join(FIXTURES, 'chats/chat-02-k-hinglish-1x.png')));
    const img = prepare(png.pixels, png.channels, png.width, png.height);
    expect(img.width).toBe(png.width * 2);
    const head = `P5\n${img.width} ${img.height}\n255\n`.length;
    let sum = 0;
    for (let i = head; i < img.pgm.length; i++) sum += img.pgm[i]!;
    expect(sum / (img.pgm.length - head)).toBeGreaterThan(128);
  });
});
