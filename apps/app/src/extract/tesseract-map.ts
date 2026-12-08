/**
 * Tesseract's block tree → OcrPage (text and boxes only). Shared by the browser worker and
 * the Node OCR test, so both read screenshots the same way.
 */
import type { OcrLine, OcrPage } from './layout.ts';

/** the parts of tesseract.js's Page that we read */
export interface TessPage {
  confidence: number;
  blocks:
    | {
        paragraphs: {
          lines: {
            bbox: { x0: number; y0: number; x1: number; y1: number };
            words: {
              text: string;
              confidence: number;
              bbox: { x0: number; y0: number; x1: number; y1: number };
              symbols?: { text: string; confidence: number }[];
            }[];
          }[];
        }[];
      }[]
    | null;
}

/**
 * The rupee sign is often read as "%", "&", "¥" or "X" right before digits ("%1,20,000").
 * A percent sign never precedes a number, so it is read as ₹; "X" only before a grouped
 * number ("X75,000"), never "x5". Same length, so character confidences stay aligned.
 */
export const fixRupee = (word: string): string =>
  word.replace(/^[%&¥](?=\d)/u, '₹').replace(/^[Xx](?=\d{1,3}(?:,\d{2,3})+(?!\d))/u, '₹');

export const toOcrPage = (page: TessPage, width: number, height: number): OcrPage => {
  const lines: OcrLine[] = [];
  for (const b of page.blocks ?? [])
    for (const p of b.paragraphs)
      for (const l of p.lines) {
        const words = l.words
          .filter((w) => w.text.trim() !== '')
          .map((w) => {
            const sym = w.symbols ?? [];
            const symText = sym.map((s) => s.text).join('');
            return {
              text: fixRupee(w.text),
              conf: w.confidence,
              ...(symText === w.text && sym.length > 0
                ? { charConf: sym.flatMap((s) => [...s.text].map(() => s.confidence)) }
                : {}),
              ...w.bbox,
            };
          });
        if (words.length) lines.push({ ...l.bbox, words });
      }
  return { width, height, lines, confidence: page.confidence };
};
