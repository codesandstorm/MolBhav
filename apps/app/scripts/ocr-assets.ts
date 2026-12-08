/**
 * The self-hosted OCR assets, read straight from npm. vite.config.ts serves them at /ocr/ in
 * dev and writes them to dist/ocr/ in the build, so the app loads every OCR file from its
 * own origin (no CDN, no remote URL) and no copy is ever committed.
 *
 *   /ocr/worker.min.js                          tesseract.js engine worker
 *   /ocr/core/tesseract-core-*-lstm.wasm.js     wasm core (embedded), 3 CPU variants
 *   /ocr/lang/{eng,hin}.traineddata.gz          language data (best_int); Hindi on request
 *
 * Only the LSTM cores are shipped: the app always runs OEM 1 (LSTM only); tesseract.js picks
 * relaxed-SIMD, SIMD or plain at run time. List sizes: npm run ocr:assets -w apps/app
 */
import { statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Cloudflare Pages serves files up to 25 MiB; keep a margin */
export const MAX_ASSET_BYTES = 20 * 1024 * 1024;

export const ocrAssets = (appDir: string): { from: string; to: string }[] => {
  const require = createRequire(join(appDir, 'package.json'));
  const pkgDir = (name: string) => dirname(require.resolve(`${name}/package.json`));
  const tjs = pkgDir('tesseract.js');
  const core = pkgDir('tesseract.js-core');
  const eng = pkgDir('@tesseract.js-data/eng');
  const hin = pkgDir('@tesseract.js-data/hin');
  const list = [
    { from: join(tjs, 'dist', 'worker.min.js'), to: 'worker.min.js' },
    { from: join(tjs, 'dist', 'worker.min.js.LICENSE.txt'), to: 'worker.min.js.LICENSE.txt' },
    ...['lstm', 'simd-lstm', 'relaxedsimd-lstm'].map((v) => ({
      from: join(core, `tesseract-core-${v}.wasm.js`),
      to: `core/tesseract-core-${v}.wasm.js`,
    })),
    { from: join(eng, '4.0.0_best_int', 'eng.traineddata.gz'), to: 'lang/eng.traineddata.gz' },
    { from: join(hin, '4.0.0_best_int', 'hin.traineddata.gz'), to: 'lang/hin.traineddata.gz' },
  ];
  for (const a of list)
    if (statSync(a.from).size > MAX_ASSET_BYTES) throw new Error(`${a.to} is over the host limit`);
  return list;
};

export const contentType = (to: string) =>
  to.endsWith('.js') ? 'text/javascript' : to.endsWith('.gz') ? 'application/gzip' : 'text/plain';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let total = 0;
  for (const a of ocrAssets(fileURLToPath(new URL('..', import.meta.url)))) {
    const n = statSync(a.from).size;
    total += n;
    console.log(`${String(n).padStart(10)}  /ocr/${a.to}`);
  }
  console.log(`${String(total).padStart(10)}  total`);
}
