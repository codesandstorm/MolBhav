/**
 * .eml uploads (S2), parsed with postal-mime on the device. The new text of the email becomes
 * one message; each quoted earlier email ("On … wrote:", an Outlook "From:/Sent:" block)
 * becomes its own earlier message, with its sender guessed from the quote header. Signatures
 * are removed. Attachments are ignored and never read.
 */
import PostalMime from 'postal-mime';
import type { SenderGuess } from '@molbhav/thread';
import { fromEmailAddress, fromQuoteHeader, type Identity } from './sender.ts';
import { splitQuote, stripSignature, tidy } from './text.ts';

export interface EmailPiece {
  text: string;
  senderGuess: SenderGuess;
  at: string | null;
}

/** depth of quoted history read from one email */
const MAX_DEPTH = 6;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#8377': '₹',
};

/** HTML-only emails: a plain-text reading (blockquotes become `>` lines). */
export const htmlToText = (html: string): string =>
  tidy(
    html
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
      .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner: string) =>
        htmlToText(inner)
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n'),
      )
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
        const k = e.toLowerCase();
        if (ENTITIES[k] !== undefined) return ENTITIES[k]!;
        if (k.startsWith('#x')) return String.fromCodePoint(Number.parseInt(k.slice(2), 16));
        if (k.startsWith('#')) return String.fromCodePoint(Number(k.slice(1)));
        return m;
      }),
  );

const isoOf = (date: string | undefined): string | null => {
  if (!date) return null;
  const t = Date.parse(date);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

/** The messages in one email, oldest first. */
export const parseEmail = async (
  raw: string | ArrayBuffer | Uint8Array,
  id: Identity,
): Promise<EmailPiece[]> => {
  const email = await PostalMime.parse(raw, { attachmentEncoding: 'arraybuffer' });
  const from = email.from && 'address' in email.from ? email.from : null;
  const top = fromEmailAddress(from?.address ?? null, from?.name ?? null, id);
  const body = email.text?.trim() ? email.text : htmlToText(email.html ?? '');
  const out: EmailPiece[] = [];
  let rest: string | null = body;
  let guess = top;
  let at = isoOf(email.date);
  for (let depth = 0; rest !== null && depth < MAX_DEPTH; depth++) {
    const q = splitQuote(rest);
    const text = stripSignature(q.body);
    if (text) out.push({ text, senderGuess: guess, at });
    if (!q.quoted) break;
    guess = q.header
      ? fromQuoteHeader(q.header, guess, id)
      : { sender: guess.sender === 'me' ? 'client' : 'me', confidence: 0.5, reason: 'quote_turn' };
    at = null;
    rest = q.quoted;
  }
  return out.reverse();
};
