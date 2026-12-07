/**
 * Copies the self-hosted OCR assets from npm into public/ocr/ (gitignored there), so the app
 * serves every OCR file from its own origin: no CDN, no remote URL.
 *
 *   public/ocr/worker.min.js                          tesseract.js engine worker
 *   public/ocr/core/tesseract-core-*-lstm.wasm.js     wasm core (embedded), 3 CPU variants
 *   public/ocr/lang/{eng,hin}.traineddata.gz          language data (best_int)
 *
 * Only the LSTM cores are copied: the app always runs OEM 1 (LSTM only). tesseract.js picks
 * relaxed-SIMD, SIMD or plain at run time. Run: node apps/app/scripts/copy-ocr.ts [--list]
 */
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url));
const out = join(app, 'public', 'ocr');
const require = createRequire(join(app, 'package.json'));
const pkgDir = (name: string) => dirname(require.resolve(`${name}/package.json`));

/** Cloudflare Pages serves files up to 25 MiB; keep a margin */
const MAX_BYTES = 20 * 1024 * 1024;

export const ocrAssets = (): { from: string; to: string }[] => {
  const tjs = pkgDir('tesseract.js');
  const core = pkgDir('tesseract.js-core');
  const eng = pkgDir('@tesseract.js-data/eng');
  const hin = pkgDir('@tesseract.js-data/hin');
  return [
    { from: join(tjs, 'dist', 'worker.min.js'), to: 'worker.min.js' },
    { from: join(tjs, 'dist', 'worker.min.js.LICENSE.txt'), to: 'worker.min.js.LICENSE.txt' },
    ...['lstm', 'simd-lstm', 'relaxedsimd-lstm'].map((v) => ({
      from: join(core, `tesseract-core-${v}.wasm.js`),
      to: `core/tesseract-core-${v}.wasm.js`,
    })),
    { from: join(eng, '4.0.0_best_int', 'eng.traineddata.gz'), to: 'lang/eng.traineddata.gz' },
    { from: join(hin, '4.0.0_best_int', 'hin.traineddata.gz'), to: 'lang/hin.traineddata.gz' },
  ];
};

const run = () => {
  const list = process.argv.includes('--list');
  let total = 0;
  for (const a of ocrAssets()) {
    const src = statSync(a.from);
    if (src.size > MAX_BYTES) throw new Error(`${a.to} is ${src.size} bytes, over the host limit`);
    const dest = join(out, a.to);
    mkdirSync(dirname(dest), { recursive: true });
    let same = false;
    try {
      const d = statSync(dest);
      same = d.size === src.size && d.mtimeMs >= src.mtimeMs;
    } catch {
      same = false;
    }
    if (!same) copyFileSync(a.from, dest);
    total += src.size;
    if (list) console.log(`${String(src.size).padStart(10)}  ocr/${a.to}`);
  }
  console.log(
    `OCR assets: ${ocrAssets().length} files, ${total} bytes in ${relative(process.cwd(), out) || '.'}`,
  );
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();
