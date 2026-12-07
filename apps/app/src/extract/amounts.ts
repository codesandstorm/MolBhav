/**
 * Amounts in a message (S2): the analyser's own parser finds them; this file adds how sure we
 * are. Confidence = parser certainty × OCR certainty of the digits. Typed, pasted and email
 * text has OCR certainty 1. The weights are rule settings, not measured accuracies.
 */
import { findAmounts, type AmountCandidate, type AmountFlag } from '@molbhav/analyser';
import { OCR_LOW, type DetectedAmount } from '@molbhav/thread';

/** how much each parser flag lowers certainty (multiplied together) */
const FLAG_WEIGHT: Record<AmountFlag, number> = {
  paise: 0.8,
  bad_grouping: 0.4,
  not_inr: 0.9,
  approximate: 0.8,
  inexact: 0.5,
  bare_small: 0.5,
  range_order: 0.3,
  competing: 0.9,
};

/** 0–1: how sure the parser is of this reading, before OCR */
export const parserCertainty = (c: AmountCandidate): number => {
  if (c.rupees === null) return 0.3;
  let p = c.strong ? 0.97 : 0.7;
  if (c.hedged) p *= 0.95;
  for (const f of c.flags) p *= FLAG_WEIGHT[f];
  return round2(p);
};

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Per-character OCR confidence (0–100, tesseract scale) for a message's text, or null for
 * typed text. Same length as the text; null entries are characters OCR did not produce
 * (spaces joined by layout, user edits).
 */
export type CharConfidence = readonly (number | null)[] | null;

/** the OCR certainty (0–1) of an amount's digits, and whether any is below OCR_LOW */
export const ocrCertainty = (
  text: string,
  start: number,
  end: number,
  conf: CharConfidence,
): { certainty: number; low: boolean } => {
  if (!conf) return { certainty: 1, low: false };
  const idx: number[] = [];
  for (let i = start; i < end; i++) if (/\d/.test(text[i] ?? '')) idx.push(i);
  if (idx.length === 0) for (let i = start; i < end; i++) if (/\S/.test(text[i] ?? '')) idx.push(i);
  const vals = idx.map((i) => conf[i]).filter((v): v is number => typeof v === 'number');
  if (vals.length === 0) return { certainty: 1, low: false };
  const min = Math.min(...vals);
  return { certainty: round2(Math.max(0, Math.min(100, min)) / 100), low: min < OCR_LOW };
};

/** every amount in the text, with its confidence; none confirmed yet */
export const detectAmounts = (text: string, conf: CharConfidence = null): DetectedAmount[] =>
  findAmounts(text).candidates.map((c) => {
    const o = ocrCertainty(text, c.span.start, c.span.end, conf);
    return {
      start: c.span.start,
      end: c.span.end,
      rupees: c.rupees === null ? null : c.rupees.toString(),
      rupeesHigh: c.rupeesHigh === null ? null : c.rupeesHigh.toString(),
      unit: c.unit,
      currency: c.currency,
      confidence: round2(parserCertainty(c) * o.certainty),
      ocrLow: o.low,
      confirmed: false,
    };
  });

/** spans of the text whose OCR confidence is below OCR_LOW, merged across spaces */
export const lowSpans = (text: string, conf: CharConfidence): { start: number; end: number }[] => {
  if (!conf) return [];
  const out: { start: number; end: number }[] = [];
  let cur: { start: number; end: number } | null = null;
  for (let i = 0; i < text.length; i++) {
    const v = conf[i];
    const low = typeof v === 'number' && v < OCR_LOW;
    if (low) {
      if (cur && (cur.end === i || /^\s*$/.test(text.slice(cur.end, i)))) cur.end = i + 1;
      else {
        if (cur) out.push(cur);
        cur = { start: i, end: i + 1 };
      }
    }
  }
  if (cur) out.push(cur);
  return out;
};
