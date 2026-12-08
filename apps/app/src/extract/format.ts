/** Display helpers for S3. Amounts stay strings of whole rupees; only formatting happens here. */
import type { DetectedAmount, InputSource } from '@molbhav/thread';

const inr = (rupees: string) => BigInt(rupees).toLocaleString('en-IN');

const UNIT: Record<string, string> = { hour: ' per hour', day: ' per day', month: ' per month' };

/** "₹1,20,000", "₹40,000–₹45,000 per day", "45,000 (not rupees)", or null if unreadable */
export const amountText = (
  a: Pick<DetectedAmount, 'rupees' | 'rupeesHigh' | 'unit' | 'currency'>,
) => {
  if (a.rupees === null) return null;
  const mark = a.currency === 'OTHER' ? '' : '₹';
  const range = a.rupeesHigh ? `–${mark}${inr(a.rupeesHigh)}` : '';
  const other = a.currency === 'OTHER' ? ' (not rupees)' : '';
  return `${mark}${inr(a.rupees)}${range}${UNIT[a.unit ?? ''] ?? ''}${other}`;
};

export const percent = (x: number) => `${Math.round(x * 100)}%`;

export const SOURCE_NAME: Record<InputSource, string> = {
  screenshot: 'Screenshot',
  email: 'Email',
  text_file: 'Text file',
  paste: 'Pasted',
};

export type Segment = { text: string; amount: number | null; low: boolean };

/**
 * The text cut into runs for highlighting: each run is inside at most one amount and is
 * either low-confidence OCR or not.
 */
export const segments = (
  text: string,
  amounts: readonly { start: number; end: number }[],
  low: readonly { start: number; end: number }[],
): Segment[] => {
  const cuts = new Set([0, text.length]);
  for (const s of [...amounts, ...low]) {
    cuts.add(Math.max(0, Math.min(text.length, s.start)));
    cuts.add(Math.max(0, Math.min(text.length, s.end)));
  }
  const pts = [...cuts].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (a === b) continue;
    const amount = amounts.findIndex((s) => s.start <= a && b <= s.end);
    const isLow = low.some((s) => s.start <= a && b <= s.end);
    const prev = out[out.length - 1];
    if (prev && prev.amount === (amount < 0 ? null : amount) && prev.low === isLow)
      prev.text += text.slice(a, b);
    else out.push({ text: text.slice(a, b), amount: amount < 0 ? null : amount, low: isLow });
  }
  return out;
};
