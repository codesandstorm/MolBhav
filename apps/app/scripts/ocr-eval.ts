/**
 * OCR evaluation on the synthetic screenshot fixtures (apps/app/test/fixtures/chats), run in
 * Node with the same tesseract.js build, language data and layout code as the app.
 *
 * Measures, against truth.json:
 * - digit accuracy: correct digits / total digits of every true amount, where a digit counts
 *   as correct when the extracted amount at that position has the same digit;
 * - exact-amount match: true amounts found with exactly the same rupees in the right bubble;
 * - sender match: bubbles whose guessed sender equals the truth.
 * Report these only as "on N synthetic fixtures". Run: npm run ocr:eval -w apps/app
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorker } from 'tesseract.js';
import { buildThread, fromBubbles } from '../src/extract/build.ts';
import { toBubbles } from '../src/extract/layout.ts';
import { toOcrPage, type TessPage } from '../src/extract/tesseract-map.ts';
import { prepare } from '../src/extract/preprocess.ts';
import { decodePng } from './png.ts';
import type { Thread } from '@molbhav/thread';

const app = fileURLToPath(new URL('..', import.meta.url));
export const FIXTURES = join(app, 'test', 'fixtures');
const require = createRequire(join(app, 'package.json'));
const langPath = join(
  dirname(require.resolve('@tesseract.js-data/eng/package.json')),
  '4.0.0_best_int',
);

export interface TruthFile {
  myEmail: string;
  fixtures: {
    id: string;
    kind: 'screenshot' | 'email' | 'text_file';
    file: string;
    messages: { sender: 'client' | 'me'; text: string; amounts: string[] }[];
  }[];
}
export const truth = (): TruthFile =>
  JSON.parse(readFileSync(join(FIXTURES, 'truth.json'), 'utf8')) as TruthFile;

export const ocrEngine = () =>
  createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none' });

export const readShot = async (
  w: Awaited<ReturnType<typeof ocrEngine>>,
  file: string,
): Promise<Thread> => {
  const png = decodePng(readFileSync(join(FIXTURES, file)));
  const { pgm, width, height } = prepare(png.pixels, png.channels, png.width, png.height);
  const { data } = await w.recognize(Buffer.from(pgm), {}, { blocks: true, text: false });
  return buildThread([
    fromBubbles(toBubbles(toOcrPage(data as unknown as TessPage, width, height))),
  ]);
};

export interface Score {
  digits: number;
  digitsRight: number;
  amounts: number;
  amountsExact: number;
  bubbles: number;
  bubblesFound: number;
  sendersRight: number;
}

export const score = (got: Thread, want: TruthFile['fixtures'][number]): Score => {
  const s: Score = {
    digits: 0,
    digitsRight: 0,
    amounts: 0,
    amountsExact: 0,
    bubbles: want.messages.length,
    bubblesFound: got.messages.length === want.messages.length ? want.messages.length : 0,
    sendersRight: 0,
  };
  want.messages.forEach((wm, i) => {
    const gm = got.messages.length === want.messages.length ? got.messages[i] : undefined;
    if (gm?.sender === wm.sender) s.sendersRight++;
    const found = gm?.amounts.map((a) => a.rupees ?? '') ?? [];
    wm.amounts.forEach((a, j) => {
      s.amounts++;
      s.digits += a.length;
      const g = found[j] ?? '';
      if (g === a) s.amountsExact++;
      for (let k = 0; k < a.length; k++) if (g[k] === a[k]) s.digitsRight++;
    });
  });
  return s;
};

const run = async () => {
  const t = truth().fixtures.filter((f) => f.kind === 'screenshot');
  const w = await ocrEngine();
  const total: Score = {
    digits: 0,
    digitsRight: 0,
    amounts: 0,
    amountsExact: 0,
    bubbles: 0,
    bubblesFound: 0,
    sendersRight: 0,
  };
  const t0 = performance.now();
  for (const f of t) {
    const got = await readShot(w, f.file);
    // fixtures are synthetic, so printing their text is safe; never do this with real input
    if (process.argv.includes('--verbose'))
      for (const gm of got.messages)
        console.log(
          `  ${gm.sender} ${JSON.stringify(gm.text)} [${gm.amounts.map((a) => `${a.rupees} c=${a.confidence} low=${a.ocrLow}`).join(', ')}]`,
        );
    const s = score(got, f);
    for (const k of Object.keys(total) as (keyof Score)[]) total[k] += s[k];
    console.log(
      `${f.id}: amounts ${s.amountsExact}/${s.amounts}, digits ${s.digitsRight}/${s.digits}, senders ${s.sendersRight}/${s.bubbles}`,
    );
  }
  await w.terminate();
  console.log(
    `on ${t.length} synthetic fixtures: digit accuracy ${total.digitsRight}/${total.digits}, ` +
      `exact amounts ${total.amountsExact}/${total.amounts}, bubbles split right ${total.bubblesFound}/${total.bubbles}, ` +
      `senders ${total.sendersRight}/${total.bubbles}, ${Math.round(performance.now() - t0)} ms`,
  );
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
