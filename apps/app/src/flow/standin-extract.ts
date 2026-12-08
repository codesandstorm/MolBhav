/**
 * STAND-IN for T1 (input and extraction, apps/app/src/extract/**). Replaced by T1's module when
 * it lands on main; only flow/seams.ts imports this file.
 *
 * Turns pasted text, an email file or a text file into a Thread, in memory. The text is never
 * stored or sent. Screenshots go through a lazily loaded OCR chunk (standin-ocr.ts), so the
 * initial bundle carries no OCR code.
 */
import { findAmounts } from '@molbhav/analyser';
import type { DetectedAmount, InputSource, Sender, Thread, ThreadMessage } from '@molbhav/thread';

export type ExtractStage = 'reading' | 'splitting' | 'amounts';

export type ExtractResult =
  | { ok: true; thread: Thread }
  | { ok: false; reason: 'empty' | 'ocr_unavailable' | 'unreadable' | 'cancelled' };

const ME = /^(me|i|you|myself|main)\s*[:\-–]\s*/i;
const SPEAKER = /^([A-Za-z][A-Za-z .'’]{0,30})\s*[:\-–]\s+/;

const amountsIn = (text: string, typed: boolean): DetectedAmount[] =>
  findAmounts(text)
    .candidates.filter((c) => c.role !== 'rejected')
    .map((c) => ({
      start: c.span.start,
      end: c.span.end,
      rupees: c.rupees === null ? null : c.rupees.toString(),
      rupeesHigh: c.rupeesHigh === null ? null : c.rupeesHigh.toString(),
      unit: c.unit,
      currency: c.currency,
      // the parser is sure of a strong, unhedged amount with no flags; typed text has no OCR doubt
      confidence: (c.strong && !c.hedged && c.flags.length === 0 ? 1 : 0.6) * (typed ? 1 : 0.8),
      ocrLow: false,
      confirmed: false,
    }));

const message = (
  id: number,
  text: string,
  sender: Sender,
  sure: boolean,
  source: InputSource,
): ThreadMessage => ({
  id: `m${id}`,
  sender,
  senderGuess: {
    sender,
    confidence: sure ? 0.9 : 0.5,
    reason: sure ? 'speaker_prefix' : 'no_prefix',
  },
  text,
  at: null,
  source,
  ocrConfidence: null,
  lowSpans: [],
  amounts: amountsIn(text, source !== 'screenshot'),
});

/**
 * Lines that start with a speaker ("Me: …", "Rahul: …") start a new message; "Me", "I", "You"
 * mark the freelancer. Text with no speakers is one message from the client, flagged for review.
 */
export const threadFromText = (raw: string, source: InputSource = 'paste'): Thread => {
  const text = raw.replace(/\r\n?/g, '\n').trim();
  if (text === '') return { messages: [] };
  const parts: { sender: Sender; sure: boolean; lines: string[] }[] = [];
  for (const line of text.split('\n')) {
    const me = ME.exec(line);
    const other = me ? null : SPEAKER.exec(line);
    if (me) parts.push({ sender: 'me', sure: true, lines: [line.slice(me[0].length)] });
    else if (other)
      parts.push({ sender: 'client', sure: true, lines: [line.slice(other[0].length)] });
    else if (parts.length > 0) parts[parts.length - 1]!.lines.push(line);
    else parts.push({ sender: 'client', sure: false, lines: [line] });
  }
  return {
    messages: parts
      .map((p) => ({ ...p, body: p.lines.join('\n').trim() }))
      .filter((p) => p.body !== '')
      .map((p, i) => message(i + 1, p.body, p.sender, p.sure, source)),
  };
};

/** an email file: the body after the headers, without quoted lines */
export const emailBody = (raw: string): string => {
  const s = raw.replace(/\r\n?/g, '\n');
  const cut = s.indexOf('\n\n');
  const body = cut === -1 ? s : s.slice(cut + 2);
  return body
    .split('\n')
    .filter((l) => !l.startsWith('>'))
    .join('\n')
    .trim();
};

export const isImage = (f: File) => f.type.startsWith('image/');
export const isEmail = (f: File) => /\.eml$/i.test(f.name) || f.type === 'message/rfc822';

/** read a file in memory and extract a thread; screenshots load the OCR chunk on demand */
export const extractFile = async (
  file: File,
  onStage: (s: ExtractStage, progress: number | null) => void,
  signal: AbortSignal,
): Promise<ExtractResult> => {
  onStage('reading', null);
  if (isImage(file)) {
    const { ocrImage } = await import('./standin-ocr.ts');
    const r = await ocrImage(file, (p) => onStage('reading', p), signal);
    if (signal.aborted) return { ok: false, reason: 'cancelled' };
    if (!r.ok) return { ok: false, reason: r.reason };
    onStage('splitting', null);
    return { ok: true, thread: threadFromText(r.text, 'screenshot') };
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (signal.aborted) return { ok: false, reason: 'cancelled' };
  onStage('splitting', null);
  await new Promise((r) => setTimeout(r, 0));
  onStage('amounts', null);
  const thread = threadFromText(
    isEmail(file) ? emailBody(text) : text,
    isEmail(file) ? 'email' : 'text_file',
  );
  return thread.messages.length === 0 ? { ok: false, reason: 'empty' } : { ok: true, thread };
};
