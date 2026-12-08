/**
 * Plain-text handling for S2: quoted replies, signatures, and splitting a pasted chat into
 * messages. Pure functions; nothing here logs or stores the text.
 */

/** A quote header: "On Tue, 3 Mar 2026 at 10:12, Asha Rao <asha@x.in> wrote:" (may wrap). */
export const QUOTE_HEADER =
  /^[ \t]*(?:On|Am|Le|El)\s[^\n]{0,200}?(?:\n[^\n]{0,200}?)?\s(?:wrote|schrieb|a écrit|escribió)\s*:[ \t]*$/im;

/** Outlook / generic markers after which everything is the earlier thread. */
const ORIGINAL_MARKERS = [
  /^[ \t]*-{2,}\s*Original Message\s*-{2,}[ \t]*$/im,
  /^[ \t]*_{5,}[ \t]*$/m,
  // Outlook: "From: X" followed within two lines by "Sent:" or "Date:"
  /^[ \t]*From:\s[^\n]+\n(?:[^\n]*\n){0,2}?[ \t]*(?:Sent|Date):\s/im,
];

const FORWARD_MARKER = /^[ \t]*-{2,}\s*Forwarded message\s*-{2,}[ \t]*$/im;
const HEADER_LINE = /^[ \t]*(?:From|Date|Sent|Subject|To|Cc):\s.*$/i;

export interface QuoteSplit {
  /** the new text, without quotes */
  body: string;
  /** the quoted earlier message (one level unquoted), when a header introduced it */
  quoted: string | null;
  /** the header line itself, e.g. "On …, Asha <asha@x.in> wrote:" */
  header: string | null;
}

const unquoteLine = (l: string) => l.replace(/^[ \t]*>[ \t]?/, '');

/**
 * Splits an email or text body at the first quote: an "On … wrote:" header, an "Original
 * Message" block or a run of `>` lines. Forwarded-message headers are removed; the forwarded
 * body stays (it is the content the user meant to share).
 */
export const splitQuote = (text: string): QuoteSplit => {
  let t = text.replace(/\r\n?/g, '\n');
  // forwarded: drop the marker and the header lines right after it
  const fw = FORWARD_MARKER.exec(t);
  if (fw) {
    const before = t.slice(0, fw.index);
    const rest = t.slice(fw.index + fw[0].length).split('\n');
    let i = 0;
    while (i < rest.length && (rest[i]!.trim() === '' || HEADER_LINE.test(rest[i]!))) i++;
    t = `${before}${rest.slice(i).join('\n')}`;
  }
  let cut = t.length;
  let header: string | null = null;
  let quotedStart = -1;
  const h = QUOTE_HEADER.exec(t);
  if (h) {
    cut = h.index;
    header = h[0].replace(/\s+/g, ' ').trim();
    quotedStart = h.index + h[0].length;
  }
  for (const re of ORIGINAL_MARKERS) {
    const m = re.exec(t);
    if (m && m.index < cut) {
      cut = m.index;
      header = null;
      quotedStart = m.index;
    }
  }
  // a run of quoted lines with no header
  const lines = t.slice(0, cut).split('\n');
  const firstQuoted = lines.findIndex((l) => /^[ \t]*>/.test(l));
  if (firstQuoted >= 0) {
    const off = lines.slice(0, firstQuoted).join('\n').length + (firstQuoted > 0 ? 1 : 0);
    if (off < cut) {
      cut = off;
      header = null;
      quotedStart = off;
    }
  }
  const body = t.slice(0, cut);
  let quoted: string | null = null;
  if (quotedStart >= 0) {
    let ql = t.slice(quotedStart).split('\n');
    if (header !== null) ql = ql.filter((l) => /^[ \t]*>/.test(l));
    else {
      // an Outlook block: skip its marker and header lines, keep "From:" as the header
      let i = 0;
      while (
        i < ql.length &&
        (ql[i]!.trim() === '' ||
          HEADER_LINE.test(ql[i]!) ||
          /^[ \t]*(?:-{2,}\s*Original Message\s*-{2,}|_{5,})[ \t]*$/i.test(ql[i]!))
      ) {
        if (/^[ \t]*From:\s/i.test(ql[i]!)) header = ql[i]!.trim();
        i++;
      }
      ql = ql.slice(i);
    }
    const q = tidy(ql.map(unquoteLine).join('\n'));
    quoted = q || null;
  }
  return { body: tidy(body), quoted, header };
};

/** Lines removed as quotes anywhere: `>` lines (for text that interleaves them). */
export const stripQuoteLines = (text: string): string =>
  tidy(
    text
      .split('\n')
      .filter((l) => !/^[ \t]*>/.test(l))
      .join('\n'),
  );

const SIGN_OFF =
  /^[ \t]*(?:thanks(?: and| &)? regards|thanks|thank you|thanks again|regards|warm regards|kind regards|best regards|best|cheers|sincerely|yours truly|dhanyavaad|dhanyawad|shukriya)[ \t]*[,!.]?[ \t]*$/i;
const MOBILE_FOOTER =
  /^[ \t]*(?:sent from my (?:iphone|ipad|android|phone|samsung|mobile)[^\n]*|get outlook for (?:ios|android)[^\n]*)$/im;

/**
 * Removes a signature: everything after an RFC 3676 "-- " line, a mobile footer, or a
 * sign-off line ("Regards,") followed by at most four short lines (a name, a title, a phone).
 */
export const stripSignature = (text: string): string => {
  let t = text.replace(/\r\n?/g, '\n');
  const dash = /^-- ?$/m.exec(t);
  if (dash) t = t.slice(0, dash.index);
  const mob = MOBILE_FOOTER.exec(t);
  if (mob) t = t.slice(0, mob.index);
  const lines = t.replace(/\s+$/, '').split('\n');
  for (let i = lines.length - 1; i >= 1 && i >= lines.length - 6; i--) {
    if (SIGN_OFF.test(lines[i]!)) {
      const tail = lines.slice(i + 1).filter((l) => l.trim() !== '');
      if (tail.length <= 4 && tail.every((l) => l.trim().length <= 60)) {
        t = lines.slice(0, i).join('\n');
      }
      break;
    }
  }
  return tidy(t);
};

export const tidy = (t: string): string =>
  t
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// ---------------------------------------------------------------- pasted chats

export interface RawChatMessage {
  text: string;
  /** the speaker name as written, when the line had one */
  speaker: string | null;
  /** local ISO 8601 (no offset) when a date and time were read */
  at: string | null;
}

/**
 * WhatsApp exports and copies:
 *   "[12/03/24, 10:15:32 AM] Asha: text"   (iOS)
 *   "12/03/2024, 10:15 am - Asha: text"     (Android)
 */
const WA_LINE =
  /^\[?(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?\]?\s*(?:-\s*)?([^:\n]{1,40}):\s?(.*)$/i;
/** "Asha: text", "Client - text", "Me: text" */
const SPEAKER_LINE = /^([A-Za-z][\w .'-]{0,30}?)\s*(?::|\s-\s)\s*(.+)$/;

const pad = (n: number) => String(n).padStart(2, '0');

/** day-first dates (India); a two-digit year is 20xx */
export const waTime = (
  d: string,
  mo: string,
  y: string,
  h: string,
  mi: string,
  s: string | undefined,
  ampm: string | undefined,
): string | null => {
  const day = Number(d);
  const month = Number(mo);
  let year = Number(y);
  if (y.length === 2) year += 2000;
  let hour = Number(h);
  const minute = Number(mi);
  const sec = s ? Number(s) : 0;
  if (ampm) {
    const pm = /^p/i.test(ampm);
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || sec > 59)
    return null;
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(sec)}`;
};

/** Is this word a common sentence start rather than a name? ("Note: …", "PS: …") */
const NOT_A_SPEAKER = /^(note|ps|p\.s|update|edit|re|fyi|total|price|budget|rate|amount|scope)$/i;

/**
 * Splits pasted text into messages, in the order written:
 * - WhatsApp-style lines (with date and time) start a new message; lines without a prefix
 *   continue the previous message;
 * - otherwise, when at least two lines start with a speaker name ("Asha: …"), those start
 *   messages;
 * - otherwise, blank lines separate messages.
 * Quoted `>` lines are dropped.
 */
export const splitChat = (text: string): RawChatMessage[] => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: RawChatMessage[] = [];

  const wa = lines.filter((l) => WA_LINE.test(l)).length;
  if (wa > 0) {
    let cur: RawChatMessage | null = null;
    for (const l of lines) {
      const m = WA_LINE.exec(l);
      if (m) {
        if (cur) out.push(cur);
        cur = {
          speaker: m[8]!.trim(),
          at: waTime(m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6], m[7]),
          text: m[9]!,
        };
      } else if (cur) cur.text += `\n${l}`;
    }
    if (cur) out.push(cur);
    return clean(out);
  }

  const speakerLines = lines.filter((l) => {
    const m = SPEAKER_LINE.exec(l);
    return m && !NOT_A_SPEAKER.test(m[1]!.trim()) && m[1]!.trim().split(' ').length <= 3;
  }).length;
  if (speakerLines >= 2) {
    let cur: RawChatMessage | null = null;
    for (const l of lines) {
      const m = SPEAKER_LINE.exec(l);
      const isSpeaker =
        m && !NOT_A_SPEAKER.test(m[1]!.trim()) && m[1]!.trim().split(' ').length <= 3;
      if (isSpeaker) {
        if (cur) out.push(cur);
        cur = { speaker: m[1]!.trim(), at: null, text: m[2]! };
      } else if (cur) cur.text += `\n${l}`;
      else if (l.trim()) cur = { speaker: null, at: null, text: l };
    }
    if (cur) out.push(cur);
    return clean(out);
  }

  return clean(
    text
      .replace(/\r\n?/g, '\n')
      .split(/\n[ \t]*\n/)
      .map((p) => ({ speaker: null, at: null, text: p })),
  );
};

const clean = (ms: RawChatMessage[]): RawChatMessage[] =>
  ms.map((m) => ({ ...m, text: stripQuoteLines(m.text) })).filter((m) => m.text !== '');
