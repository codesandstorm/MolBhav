// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { amountsConfirmed } from '@molbhav/thread';
import { buildThread, fromEmail, fromText } from '../../src/extract/build.ts';
import { htmlToText, parseEmail } from '../../src/extract/email.ts';
import { toBubbles, readDate, splitTime, type OcrLine } from '../../src/extract/layout.ts';
import {
  confirmAmount,
  correctAmount,
  dropAmount,
  pendingAmounts,
  setSender,
  setText,
} from '../../src/extract/review.ts';
import { FIXTURES, truth } from '../../scripts/ocr-eval.ts';

const T = truth();
const read = (f: string) => readFileSync(join(FIXTURES, f));

describe('email and text fixtures match their ground truth', () => {
  for (const f of T.fixtures.filter((x) => x.kind !== 'screenshot')) {
    it(f.id, async () => {
      const id = { myEmail: T.myEmail };
      const group =
        f.kind === 'email'
          ? fromEmail(await parseEmail(new Uint8Array(read(f.file)), id))
          : fromText(read(f.file).toString('utf8'), 'text_file', id);
      const t = buildThread([group]);
      expect(t.messages.map((m) => ({ sender: m.sender, text: m.text }))).toEqual(
        f.messages.map((m) => ({ sender: m.sender, text: m.text })),
      );
      expect(t.messages.map((m) => m.amounts.map((a) => a.rupees))).toEqual(
        f.messages.map((m) => m.amounts),
      );
    });
  }
  it('an email has its Date as ISO 8601 and the quoted one has none', async () => {
    const p = await parseEmail(new Uint8Array(read('emails/email-01-reply-quote.eml')), {});
    expect(p.map((x) => x.at)).toEqual([null, '2026-03-10T04:42:00.000Z']);
  });
  it('html emails become text, blockquotes become quotes', () => {
    expect(htmlToText('<p>Hi &amp; bye</p><blockquote>old 40k</blockquote>')).toBe(
      'Hi & bye\n> old 40k',
    );
  });
});

describe('thread building', () => {
  it('orders groups by time when every group has one, and drops quoted duplicates', () => {
    const later = fromText('12/03/2026, 11:00 am - You: 50k final', 'paste', {});
    const earlier = fromText(
      '11/03/2026, 9:00 am - Neha: 40k?\n11/03/2026, 9:30 am - You: 50k final',
      'paste',
      {},
    );
    const t = buildThread([later, earlier]);
    expect(t.messages.map((m) => m.text)).toEqual(['40k?', '50k final']);
    expect(t.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
  });
  it('keeps the order given when a group has no time', () => {
    const a = fromText('first 10k', 'paste', {});
    const b = fromText('12/03/2026, 11:00 am - You: second', 'paste', {});
    expect(buildThread([a, b]).messages.map((m) => m.text)).toEqual(['first 10k', 'second']);
  });
});

describe('screenshot layout', () => {
  const line = (x0: number, y0: number, x1: number, text: string, conf = 95): OcrLine => ({
    x0,
    y0,
    x1,
    y1: y0 + 30,
    words: text.split(' ').map((t) => ({ text: t, conf, x0, y0, x1, y1: y0 + 30 })),
  });
  const page = (lines: OcrLine[]) => ({ width: 800, height: 1600, lines, confidence: 90 });

  it('groups lines into bubbles, reads side, date and time, skips chrome', () => {
    const b = toBubbles(
      page([
        line(30, 60, 300, 'Contact name'), // header strip
        line(330, 200, 470, '3 April 2026'),
        line(40, 280, 500, 'Can you do'),
        line(40, 320, 200, '45k? 4:15 pm'),
        line(400, 420, 760, 'Logo is 60k'),
        line(640, 460, 760, '4:20 pm'),
      ]),
    );
    expect(b.map((x) => [x.senderGuess.sender, x.text, x.at])).toEqual([
      ['client', 'Can you do 45k?', '2026-04-03T16:15:00'],
      ['me', 'Logo is 60k', '2026-04-03T16:20:00'],
    ]);
    expect(b[0]!.conf).toHaveLength(b[0]!.text.length);
  });
  it('dates and times', () => {
    expect(readDate('12 March 2026')).toBe('2026-03-12');
    expect(readDate('March 12, 2026')).toBe('2026-03-12');
    expect(readDate('12/03/2026')).toBe('2026-03-12');
    expect(readDate('Today')).toBeNull();
    expect(splitTime('ok 10:42 am')).toEqual({ text: 'ok', time: '10:42' });
    expect(splitTime('12:30 pm')).toEqual({ text: '12:30 pm', time: null });
  });
});

describe('the review gate (USER DECISION on every amount)', () => {
  const t0 = buildThread([fromText('Client: 40k?\nMe: 50k, or 45k with 50% advance', 'paste', {})]);

  it('is closed until every readable amount is confirmed', () => {
    expect(amountsConfirmed(t0)).toBe(false);
    expect(pendingAmounts(t0)).toBe(3);
    let t = confirmAmount(t0, 'm1', 0);
    t = confirmAmount(t, 'm2', 0);
    expect(amountsConfirmed(t)).toBe(false);
    t = confirmAmount(t, 'm2', 1);
    expect(amountsConfirmed(t)).toBe(true);
  });
  it('a correction confirms with the typed value; unreadable input is refused', () => {
    const t = correctAmount(t0, 'm1', 0, '42k')!;
    expect(t.messages[0]!.amounts[0]).toMatchObject({
      rupees: '42000',
      confirmed: true,
      confidence: 1,
    });
    expect(correctAmount(t0, 'm1', 0, 'some')).toBeNull();
    expect(correctAmount(t0, 'm1', 0, '45000')!.messages[0]!.amounts[0]!.rupees).toBe('45000');
  });
  it('not-an-amount removes it; editing text re-reads amounts and clears OCR flags', () => {
    expect(dropAmount(t0, 'm1', 0).messages[0]!.amounts).toEqual([]);
    const c = confirmAmount(t0, 'm1', 0);
    const e = setText(c, 'm1', '40k? or 35k');
    expect(e.messages[0]!.amounts.map((a) => [a.rupees, a.confirmed])).toEqual([
      ['40000', true],
      ['35000', false],
    ]);
    expect(e.messages[0]!.lowSpans).toEqual([]);
  });
  it('the Client/Me toggle is a certain user choice', () => {
    expect(setSender(t0, 'm1', 'me').messages[0]!.senderGuess).toEqual({
      sender: 'me',
      confidence: 1,
      reason: 'user_toggle',
    });
  });
});
