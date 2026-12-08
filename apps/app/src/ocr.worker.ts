/**
 * OCR Worker (S2). Created only when the user adds a screenshot. It runs tesseract.js, whose
 * own engine worker, wasm core and language data are all served from this origin under
 * /ocr/ (served from npm by vite.config.ts and scripts/ocr-assets.ts): no CDN, no remote URL. English is loaded
 * first; Hindi data is fetched only when the user asks for it.
 *
 * Privacy: the image arrives by postMessage and only text with boxes goes back. Nothing is
 * logged, cached or sent; tesseract's IndexedDB cache is off (cacheMethod 'none').
 */
import { createWorker, type Worker as TessWorker } from 'tesseract.js';
import { toOcrPage, type TessPage } from './extract/tesseract-map.ts';
import { prepare } from './extract/preprocess.ts';
import type { OcrRequest, OcrResponse } from './extract/ocr.ts';

const base = new URL(`${import.meta.env.BASE_URL}ocr/`, self.location.origin).href;

let tess: Promise<TessWorker> | null = null;
let langs = 'eng';
let current: number | null = null;

const post = (r: OcrResponse) => self.postMessage(r);

const engine = (want: string): Promise<TessWorker> => {
  if (!tess) {
    langs = want;
    tess = createWorker(want, 1 /* OEM.LSTM_ONLY */, {
      workerPath: `${base}worker.min.js`,
      corePath: `${base}core`,
      langPath: `${base}lang`,
      workerBlobURL: false,
      cacheMethod: 'none',
      gzip: true,
      logger: (m) => {
        if (current !== null)
          post({ type: 'progress', id: current, status: m.status, progress: m.progress });
      },
    });
    return tess;
  }
  if (want !== langs) {
    langs = want;
    tess = tess.then(async (w) => {
      await w.reinitialize(want, 1);
      return w;
    });
  }
  return tess;
};

self.addEventListener('message', async (ev: MessageEvent<OcrRequest>) => {
  const { id, image, hindi } = ev.data;
  current = id;
  try {
    const bmp = await createImageBitmap(image);
    const { width, height } = bmp;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no_canvas');
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = prepare(ctx.getImageData(0, 0, width, height).data, 4, width, height);
    const w = await engine(hindi ? 'eng+hin' : 'eng');
    const { data } = await w.recognize(img.pgm as never, {}, { blocks: true, text: false });
    post({
      type: 'done',
      id,
      page: toOcrPage(data as unknown as TessPage, img.width, img.height),
    });
  } catch (e) {
    // the error names the step that failed; it never contains the image or its text
    post({ type: 'error', id, message: e instanceof Error ? e.name : 'ocr_failed' });
    tess = null;
  } finally {
    current = null;
  }
});
