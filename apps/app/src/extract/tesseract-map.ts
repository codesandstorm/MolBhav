/**
 * Tesseract's block tree → OcrPage (text and boxes only). Shared by the browser worker and
 * the Node OCR test, so both read screenshots the same way.
 */
import type { OcrLine, OcrPage } from './layout.ts';

/** the parts of tesseract.js's Page that we read */
export interface TessPage {
  confidence: number;
  blocks: {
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
  }[] | null;
}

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
              text: w.text,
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
