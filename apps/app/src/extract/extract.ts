/**
 * S2: every accepted input → one Thread, all on the device. postal-mime and the OCR Worker
 * are imported only when an email or a screenshot is present, so a paste never loads them.
 */
import type { Thread } from '@molbhav/thread';
import { buildThread, fromBubbles, fromEmail, fromText, type Group } from './build.ts';
import { checkFileText, type FileKind, type Rejection } from './limits.ts';
import { toBubbles } from './layout.ts';
import type { Identity } from './sender.ts';

export interface ExtractInput {
  files: readonly { file: File; kind: FileKind }[];
  paste: string;
  identity: Identity;
  /** load Hindi OCR data too (only when the user asks) */
  hindi: boolean;
}

export type ExtractStep =
  | { kind: 'ocr'; index: number; of: number; progress: number }
  | { kind: 'email'; index: number; of: number };

export interface ExtractResult {
  thread: Thread;
  /** files that could not be read, each with a plain reason */
  problems: Rejection[];
}

export const extract = async (
  input: ExtractInput,
  onStep?: (s: ExtractStep) => void,
): Promise<ExtractResult> => {
  const groups: Group[] = [];
  const problems: Rejection[] = [];
  const shots = input.files.filter((f) => f.kind === 'screenshot');
  const emails = input.files.filter((f) => f.kind === 'email');
  let shot = 0;
  let mail = 0;

  for (const { file, kind } of input.files) {
    try {
      if (kind === 'screenshot') {
        const { recognise } = await import('./ocr.ts');
        const index = ++shot;
        onStep?.({ kind: 'ocr', index, of: shots.length, progress: 0 });
        const page = await recognise(file, {
          hindi: input.hindi,
          onProgress: (status, progress) =>
            status === 'recognizing text' &&
            onStep?.({ kind: 'ocr', index, of: shots.length, progress }),
        });
        const g = fromBubbles(toBubbles(page));
        if (g.length === 0)
          problems.push({
            name: file.name,
            reason: 'empty',
            message: `No text was found in ${file.name}. Try a sharper screenshot.`,
          });
        groups.push(g);
      } else if (kind === 'email') {
        onStep?.({ kind: 'email', index: ++mail, of: emails.length });
        const { parseEmail } = await import('./email.ts');
        const pieces = await parseEmail(await file.arrayBuffer(), input.identity);
        const tooLong = pieces.map((p) => checkFileText(file.name, p.text)).find(Boolean);
        if (tooLong) problems.push(tooLong);
        else groups.push(fromEmail(pieces));
      } else {
        const text = await file.text();
        const tooLong = checkFileText(file.name, text);
        if (tooLong) problems.push(tooLong);
        else groups.push(fromText(text, 'text_file', input.identity));
      }
    } catch {
      // the reason is generic on purpose: an error message could echo file content
      problems.push({
        name: file.name,
        reason: 'unsupported_type',
        message: `${file.name} could not be read on this device.`,
      });
    }
  }
  if (input.paste.trim()) groups.push(fromText(input.paste, 'paste', input.identity));
  return { thread: buildThread(groups), problems };
};
