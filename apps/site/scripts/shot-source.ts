/**
 * The app screens the showcase shows as product shots, and the app source files each one is
 * drawn from. test/product-shot.test.ts fails when one of those files changes after the shot
 * was taken, so the site never shows a screen the app no longer has.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SHOTS = {
  input: ['extract/Input.tsx', 'copy.ts'],
  review: ['extract/Input.tsx', 'extract/Review.tsx', 'extract/extract.ts'],
  understand: ['flow/S4Understand.tsx', 'flow/copy.ts'],
  playbook: ['flow/S5Playbook.tsx', 'flow/playbook.ts'],
} as const;
export type ShotId = keyof typeof SHOTS;
export const SHOT_IDS = Object.keys(SHOTS) as ShotId[];

/**
 * The conversation on every shot: T1's synthetic test fixture, a made-up
 * chat screenshot (apps/app/test/fixtures/chats/<id>.png, no real client text) that the app
 * reads with its own on-device OCR. truth.json holds what it says.
 */
export const REVIEW_FIXTURE = 'chat-02-k-hinglish';
export const fixtureImage = (id = REVIEW_FIXTURE) =>
  join(import.meta.dirname, '..', '..', 'app', 'test', 'fixtures', 'chats', `${id}.png`);

const app = join(import.meta.dirname, '..', '..', 'app');

export const shotSourceHash = (id: ShotId): string => {
  const h = createHash('sha256');
  for (const f of SHOTS[id]) {
    h.update(`${f}\n`);
    h.update(readFileSync(join(app, 'src', f), 'utf8').replace(/\r\n/g, '\n'));
  }
  return h.digest('hex');
};

interface Truth {
  fixtures: { id: string; messages: { sender: string; text: string }[] }[];
}
/** The fixture's last client message. */
export const fixtureMessage = (id = REVIEW_FIXTURE): string => {
  const truth = JSON.parse(
    readFileSync(join(app, 'test', 'fixtures', 'truth.json'), 'utf8'),
  ) as Truth;
  const f = truth.fixtures.find((x) => x.id === id);
  const m = f?.messages.filter((x) => x.sender === 'client').at(-1);
  if (!m) throw new Error(`no client message in fixture ${id}`);
  return m.text;
};
