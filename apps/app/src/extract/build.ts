/**
 * S2 output: pieces from every input become one Thread (packages/thread/src/types.ts).
 * Each input (a screenshot, an email, a text file, the paste) is a group with its own order.
 * Groups are ordered by time when every group has one; otherwise they keep the order the
 * user added them. A message repeated across groups (an email quoting an earlier one) is
 * kept once, preferring the copy with a time.
 */
import type { InputSource, SenderGuess, Thread, ThreadMessage } from '@molbhav/thread';
import { detectAmounts, lowSpans, type CharConfidence } from './amounts.ts';
import type { Bubble } from './layout.ts';
import { fromSpeakerName, type Identity } from './sender.ts';
import { splitChat } from './text.ts';
import type { EmailPiece } from './email.ts';

export interface Piece {
  text: string;
  conf: CharConfidence;
  senderGuess: SenderGuess;
  at: string | null;
  source: InputSource;
  ocrConfidence: number | null;
}

export type Group = Piece[];

export const fromBubbles = (bubbles: readonly Bubble[]): Group =>
  bubbles
    .filter((b) => b.text.trim() !== '')
    .map((b) => {
      // trim the text and its confidences together
      const lead = b.text.length - b.text.trimStart().length;
      const text = b.text.trim();
      return {
        text,
        conf: b.conf.slice(lead, lead + text.length),
        senderGuess: b.senderGuess,
        at: b.at,
        source: 'screenshot' as const,
        ocrConfidence: b.ocrConfidence,
      };
    });

export const fromEmail = (pieces: readonly EmailPiece[]): Group =>
  pieces.map((p) => ({ ...p, conf: null, source: 'email' as const, ocrConfidence: null }));

export const fromText = (
  text: string,
  source: 'paste' | 'text_file',
  id: Identity,
): Group => {
  const raw = splitChat(text);
  const speakers = [...new Set(raw.map((r) => r.speaker).filter((s): s is string => !!s))];
  return raw.map((r) => ({
    text: r.text,
    conf: null,
    senderGuess: fromSpeakerName(r.speaker, id, speakers),
    at: r.at,
    source,
    ocrConfidence: null,
  }));
};

const key = (p: Piece) => `${p.senderGuess.sender}|${p.text.replace(/\s+/g, ' ').toLowerCase()}`;

const firstTime = (g: Group) =>
  g
    .map((p) => p.at)
    .filter((a): a is string => a !== null)
    .sort()[0] ?? null;

/** sort by time only when every item has one (stable); otherwise keep the given order */
const byTimeIfAll = <T>(xs: T[], at: (x: T) => string | null): T[] =>
  xs.every((x) => at(x) !== null)
    ? xs
        .map((x, i) => ({ x, i }))
        .sort((a, b) => cmpTime(at(a.x)!, at(b.x)!) || a.i - b.i)
        .map((e) => e.x)
    : xs;

/** ISO strings with an offset compare as instants; local ones (no offset) as written */
const cmpTime = (a: string, b: string) => {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  return Number.isNaN(ta) || Number.isNaN(tb) ? a.localeCompare(b) : ta - tb;
};

export const toMessage = (p: Piece, id: string): ThreadMessage => ({
  id,
  sender: p.senderGuess.sender,
  senderGuess: p.senderGuess,
  text: p.text,
  at: p.at,
  source: p.source,
  ocrConfidence: p.ocrConfidence,
  lowSpans: lowSpans(p.text, p.conf),
  amounts: detectAmounts(p.text, p.conf),
});

export const buildThread = (groups: readonly Group[]): Thread => {
  const ordered = byTimeIfAll(
    groups.filter((g) => g.length > 0).map((g) => byTimeIfAll([...g], (p) => p.at)),
    firstTime,
  );
  const seen = new Map<string, number>();
  const flat: Piece[] = [];
  for (const g of ordered)
    for (const p of g) {
      const k = key(p);
      const at = seen.get(k);
      if (at === undefined) {
        seen.set(k, flat.length);
        flat.push(p);
      } else if (flat[at]!.at === null && p.at !== null) flat[at] = { ...flat[at]!, at: p.at };
    }
  return { messages: flat.map((p, i) => toMessage(p, `m${i + 1}`)) };
};
