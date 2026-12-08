/**
 * Chat screenshots: from OCR lines with word boxes to message bubbles. Lines that sit close
 * together and share a left edge form one bubble; the bubble's horizontal position gives the
 * sender (fromBubbleSide). Date separators set the day for the times read inside bubbles.
 * App chrome (status bar, header, input bar) is the top and bottom strips of the image.
 */
import type { SenderGuess } from '@molbhav/thread';
import { fromBubbleSide } from './sender.ts';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface OcrWord extends Box {
  text: string;
  /** 0–100 */
  conf: number;
  /** per UTF-16 unit of `text`, 0–100, when the engine gave symbol confidences */
  charConf?: number[];
}
export interface OcrLine extends Box {
  words: OcrWord[];
}
/** what the OCR worker returns for one image: no image data, only text and boxes */
export interface OcrPage {
  width: number;
  height: number;
  lines: OcrLine[];
  /** mean word confidence 0–100 */
  confidence: number;
}

export interface Bubble {
  text: string;
  /** per character, 0–100; null for joining spaces */
  conf: (number | null)[];
  box: Box;
  senderGuess: SenderGuess;
  /** local ISO 8601 when a date separator and a bubble time were both read */
  at: string | null;
  /** HH:MM read in the bubble, kept for ordering within a day */
  time: string | null;
  ocrConfidence: number;
}

/** top and bottom strips treated as app chrome (fractions of the height) */
export const CHROME_TOP = 0.08;
export const CHROME_BOTTOM = 0.06;

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** "12 March 2026", "March 12, 2026", "12/03/2026" → "2026-03-12"; else null */
export const readDate = (s: string): string | null => {
  const t = s.trim().toLowerCase();
  let m = /^(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})$/.exec(t);
  if (m) return ymd(Number(m[3]), MONTHS.indexOf(m[2]!.slice(0, 3) as never) + 1, Number(m[1]));
  m = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(t);
  if (m) return ymd(Number(m[3]), MONTHS.indexOf(m[1]!.slice(0, 3) as never) + 1, Number(m[2]));
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (m) return ymd(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
};
const ymd = (y: number, mo: number, d: number) =>
  mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : null;

/** a bubble's trailing time ("10:42 am", "22:05", "10.42 PM ✓✓"), with OCR noise for ticks */
const TRAILING_TIME = /\s*(\d{1,2})[:.](\d{2})\s?([ap]\.?\s?m\.?)?(?:\s*[✓✔vVW/'"]{1,3})?\s*$/i;

export const splitTime = (text: string): { text: string; time: string | null } => {
  const m = TRAILING_TIME.exec(text);
  if (!m || m.index === 0) return { text, time: null };
  let h = Number(m[1]);
  const mi = Number(m[2]);
  if (m[3]) {
    const pm = /^p/i.test(m[3]);
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (h > 23 || mi > 59) return { text, time: null };
  return { text: text.slice(0, m.index), time: `${pad(h)}:${pad(mi)}` };
};

const ONLY_TIME = /^\d{1,2}[:.]\d{2}\s?(?:[ap]\.?\s?m\.?)?(?:\s*[✓✔vVW/'"]{1,3})?$/i;

const SYSTEM_LINE =
  /end-to-end encrypted|messages and calls are|^today$|^yesterday$|joined using|security code/i;

const lineText = (l: OcrLine) => l.words.map((w) => w.text).join(' ');
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

/** Groups a page's lines into bubbles, top to bottom. */
export const toBubbles = (page: OcrPage): Bubble[] => {
  const { width, height } = page;
  const lines = page.lines
    .filter((l) => l.words.some((w) => w.text.trim() !== ''))
    .filter((l) => l.y1 > height * CHROME_TOP && l.y0 < height * (1 - CHROME_BOTTOM))
    .sort((a, b) => a.y0 - b.y0);
  const lh = median(lines.map((l) => l.y1 - l.y0)) || 20;
  const tol = width * 0.06;

  const groups: { lines: OcrLine[]; date: string | null }[] = [];
  let date: string | null = null;
  let cur: OcrLine[] = [];
  const flush = () => {
    if (cur.length) groups.push({ lines: cur, date });
    cur = [];
  };
  for (const l of lines) {
    const txt = lineText(l).trim();
    const centred = Math.abs(l.x0 - (width - l.x1)) < width * 0.08 && l.x1 - l.x0 < width * 0.6;
    const d = centred ? readDate(txt) : null;
    if (d || (centred && SYSTEM_LINE.test(txt))) {
      flush();
      if (d) date = d;
      continue;
    }
    const prev = cur[cur.length - 1];
    // a line that is only a time ("10:11 am") closes the bubble above it
    if (prev && l.y0 - prev.y1 < lh && ONLY_TIME.test(txt)) {
      cur.push(l);
      flush();
      continue;
    }
    // lines inside a bubble sit closer than the padding and margin between two bubbles
    const close = prev && l.y0 - prev.y1 < lh;
    const aligned =
      prev &&
      (Math.abs(l.x0 - cur[0]!.x0) < tol ||
        // a short last line with the time can be right-aligned inside the bubble
        (Math.abs(l.x1 - Math.max(...cur.map((c) => c.x1))) < tol && l.x0 >= cur[0]!.x0 - tol));
    if (!close || !aligned) flush();
    cur.push(l);
  }
  flush();

  return groups.map(({ lines: ls, date: day }) => {
    let text = '';
    const conf: (number | null)[] = [];
    for (const [i, l] of ls.entries()) {
      if (i > 0) {
        text += ' ';
        conf.push(null);
      }
      for (const [j, w] of l.words.entries()) {
        if (j > 0) {
          text += ' ';
          conf.push(null);
        }
        text += w.text;
        const cc = w.charConf?.length === w.text.length ? w.charConf : null;
        for (let k = 0; k < w.text.length; k++) conf.push(Math.min(w.conf, cc?.[k] ?? w.conf));
      }
    }
    const st = splitTime(text);
    const words = ls.flatMap((l) => l.words);
    const box = {
      x0: Math.min(...ls.map((l) => l.x0)),
      y0: Math.min(...ls.map((l) => l.y0)),
      x1: Math.max(...ls.map((l) => l.x1)),
      y1: Math.max(...ls.map((l) => l.y1)),
    };
    return {
      text: st.text,
      conf: conf.slice(0, st.text.length),
      box,
      senderGuess: fromBubbleSide(box.x0, box.x1, width),
      at: day && st.time ? `${day}T${st.time}:00` : null,
      time: st.time,
      ocrConfidence: Math.round(words.reduce((s, w) => s + w.conf, 0) / (words.length || 1)),
    };
  });
};
