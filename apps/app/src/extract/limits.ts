/**
 * S1 input limits. Each kind of input has its own size and count limit, and every rejection
 * has its own plain reason. These are rules, not claims: screens render them under data-rule.
 */
import type { InputSource } from '@molbhav/thread';

const KB = 1024;
const MB = 1024 * KB;

export const LIMITS = {
  /** screenshots per run: a long chat is a handful of screens */
  screenshots: { count: 10, bytes: 8 * MB },
  /** a single email is small; attachments are ignored */
  emails: { count: 10, bytes: 2 * MB },
  textFiles: { count: 5, bytes: 200 * KB },
  /** characters of pasted text */
  pasteChars: 20_000,
  /** characters kept from one email or text file after quotes are removed */
  fileChars: 20_000,
} as const;

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
const EML_EXT = /\.eml$/i;
const TXT_EXT = /\.txt$/i;

export type FileKind = Exclude<InputSource, 'paste'>;

export type RejectReason =
  | 'unsupported_type'
  | 'empty'
  | 'too_big'
  | 'too_many'
  | 'paste_too_long'
  | 'file_too_long';

export interface Rejection {
  /** the file name, or 'paste' */
  name: string;
  reason: RejectReason;
  message: string;
}

const mb = (n: number) => `${Math.round(n / MB)} MB`;
const kb = (n: number) => `${Math.round(n / KB)} KB`;
const size = (n: number) => (n >= MB ? mb(n) : kb(n));

export const kindOf = (f: { name: string; type: string }): FileKind | null => {
  if ((IMAGE_TYPES as readonly string[]).includes(f.type) || IMAGE_EXT.test(f.name))
    return 'screenshot';
  if (f.type === 'message/rfc822' || EML_EXT.test(f.name)) return 'email';
  if (TXT_EXT.test(f.name) || f.type === 'text/plain') return 'text_file';
  return null;
};

const limitOf = (k: FileKind) =>
  k === 'screenshot' ? LIMITS.screenshots : k === 'email' ? LIMITS.emails : LIMITS.textFiles;

const noun = (k: FileKind) =>
  k === 'screenshot' ? 'screenshots' : k === 'email' ? 'emails' : 'text files';

/**
 * Splits picked files into accepted ones and rejections. `already` counts the files of each
 * kind accepted before, so the limits hold across several drops.
 */
export const checkFiles = <F extends { name: string; type: string; size: number }>(
  files: readonly F[],
  already: Partial<Record<FileKind, number>> = {},
): { accepted: { file: F; kind: FileKind }[]; rejected: Rejection[] } => {
  const accepted: { file: F; kind: FileKind }[] = [];
  const rejected: Rejection[] = [];
  const count: Record<FileKind, number> = {
    screenshot: already.screenshot ?? 0,
    email: already.email ?? 0,
    text_file: already.text_file ?? 0,
  };
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind) {
      rejected.push({
        name: file.name,
        reason: 'unsupported_type',
        message: `${file.name}: this type of file can’t be read. Use a PNG, JPG or WebP screenshot, an .eml email or a .txt file.`,
      });
      continue;
    }
    const lim = limitOf(kind);
    if (file.size === 0) {
      rejected.push({ name: file.name, reason: 'empty', message: `${file.name} is empty.` });
    } else if (file.size > lim.bytes) {
      rejected.push({
        name: file.name,
        reason: 'too_big',
        message: `${file.name} is ${size(file.size)}. ${noun(kind)[0]!.toUpperCase()}${noun(kind).slice(1)} can be up to ${size(lim.bytes)} each.`,
      });
    } else if (count[kind] >= lim.count) {
      rejected.push({
        name: file.name,
        reason: 'too_many',
        message: `${file.name} was not added: you can add up to ${lim.count} ${noun(kind)} at a time.`,
      });
    } else {
      count[kind]++;
      accepted.push({ file, kind });
    }
  }
  return { accepted, rejected };
};

export const checkPaste = (text: string): Rejection | null =>
  text.length > LIMITS.pasteChars
    ? {
        name: 'paste',
        reason: 'paste_too_long',
        message: `The pasted text is ${text.length.toLocaleString('en-IN')} characters. Paste up to ${LIMITS.pasteChars.toLocaleString('en-IN')}: the last few messages are enough.`,
      }
    : null;

export const checkFileText = (name: string, text: string): Rejection | null =>
  text.length > LIMITS.fileChars
    ? {
        name,
        reason: 'file_too_long',
        message: `${name} has more than ${LIMITS.fileChars.toLocaleString('en-IN')} characters of new text. Trim it to the last few messages.`,
      }
    : null;
