// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { OCR_LOW, SENDER_SURE } from '@molbhav/thread';
import { detectAmounts, lowSpans, ocrCertainty } from '../../src/extract/amounts.ts';
import {
  fromBubbleSide,
  fromEmailAddress,
  fromQuoteHeader,
  fromSpeakerName,
} from '../../src/extract/sender.ts';
import { checkFiles, checkPaste, LIMITS } from '../../src/extract/limits.ts';
import { fixRupee } from '../../src/extract/tesseract-map.ts';

const me = { myEmail: 'Me@Example.test' };

describe('sender guess', () => {
  it('email From against my email, case-insensitively', () => {
    expect(fromEmailAddress('me@example.test', null, me)).toMatchObject({
      sender: 'me',
      reason: 'email_from_me',
    });
    expect(fromEmailAddress('asha@c.example', null, me)).toMatchObject({ sender: 'client' });
    const unknown = fromEmailAddress('asha@c.example', null, {});
    expect(unknown.sender).toBe('client');
    expect(unknown.confidence).toBeLessThan(SENDER_SURE);
  });
  it('quote headers name the earlier sender', () => {
    const top = fromEmailAddress('asha@c.example', null, me);
    expect(fromQuoteHeader('On Mon, Me <me@example.test> wrote:', top, me)).toMatchObject({
      sender: 'me',
      reason: 'quote_header',
    });
    // without settings, the turn alternates and the user is asked to check
    const g = fromQuoteHeader('On Mon, Someone wrote:', top, {});
    expect(g.sender).toBe('me');
    expect(g.confidence).toBeLessThan(SENDER_SURE);
  });
  it('speaker names', () => {
    expect(fromSpeakerName('You', {}, []).sender).toBe('me');
    expect(fromSpeakerName('Client', {}, []).sender).toBe('client');
    expect(fromSpeakerName('Neha', {}, ['Neha', 'You'])).toMatchObject({
      sender: 'client',
      reason: 'speaker_only_name',
    });
    expect(fromSpeakerName('Sam', { myName: 'sam' }, [])).toMatchObject({ sender: 'me' });
    expect(fromSpeakerName(null, {}, []).confidence).toBeLessThan(SENDER_SURE);
  });
  it('bubble side: right is me, left is the client, wide bubbles are unsure', () => {
    expect(fromBubbleSide(600, 1040, 1080)).toMatchObject({ sender: 'me', reason: 'bubble_right' });
    expect(fromBubbleSide(40, 300, 1080)).toMatchObject({
      sender: 'client',
      reason: 'bubble_left',
    });
    expect(fromBubbleSide(40, 300, 1080).confidence).toBeGreaterThanOrEqual(SENDER_SURE);
    expect(fromBubbleSide(40, 1040, 1080).confidence).toBeLessThan(SENDER_SURE);
  });
});

describe('amounts and confidence', () => {
  it.each([
    ['Budget is ₹1,20,000', '120000'],
    ['can do 45k', '45000'],
    ['around 1.5L', '150000'],
    ['30 hazaar me final', '30000'],
    ['Rs. 6,000 per day', '6000'],
  ])('reads %s', (text, rupees) => {
    const [a] = detectAmounts(text);
    expect(a).toMatchObject({ rupees, confirmed: false, ocrLow: false });
    expect(text.slice(a!.start, a!.end)).toMatch(/\d/);
  });
  it('typed text has OCR certainty 1, so confidence is the parser certainty', () => {
    expect(detectAmounts('₹45,000')[0]!.confidence).toBeGreaterThan(0.9);
    // a bare small number is unsure even when typed
    expect(detectAmounts('do it for 40')[0]?.confidence ?? 0).toBeLessThan(0.5);
  });
  it('multiplies parser certainty by the lowest OCR confidence of the digits', () => {
    const text = 'pay ₹45,000 now';
    const conf = [...text].map((_, i) => (i === 6 ? 40 : 95));
    const [a] = detectAmounts(text, conf);
    expect(a!.ocrLow).toBe(true);
    expect(a!.confidence).toBeLessThan(0.4);
    const clean = detectAmounts(
      text,
      [...text].map(() => 95),
    )[0]!;
    expect(clean.ocrLow).toBe(false);
    expect(clean.confidence).toBeCloseTo(0.92, 2);
  });
  it('ignores letters around the digits but uses them for word amounts', () => {
    const t = 'tees hazaar';
    expect(
      ocrCertainty(
        t,
        0,
        t.length,
        [...t].map(() => 50),
      ),
    ).toEqual({ certainty: 0.5, low: true });
  });
  it('low spans merge across spaces', () => {
    const t = 'ab cd ef';
    const c = [90, 90, null, 50, 50, null, 50, 90];
    expect(lowSpans(t, c)).toEqual([{ start: 3, end: 7 }]);
    expect(lowSpans(t, null)).toEqual([]);
    expect(OCR_LOW).toBe(70);
  });
  it('reads a misread rupee sign before digits, never a percentage', () => {
    expect(fixRupee('%1,20,000.')).toBe('₹1,20,000.');
    expect(fixRupee('X75,000')).toBe('₹75,000');
    expect(fixRupee('x5')).toBe('x5');
    expect(fixRupee('50%')).toBe('50%');
  });
});

describe('input limits', () => {
  const f = (name: string, size: number, type = '') => ({ name, size, type });
  it('accepts each kind and rejects with a reason per file', () => {
    const r = checkFiles([
      f('a.png', 1000, 'image/png'),
      f('b.eml', 1000),
      f('c.txt', 10),
      f('d.pdf', 10, 'application/pdf'),
      f('e.jpg', 0, 'image/jpeg'),
      f('f.webp', LIMITS.screenshots.bytes + 1, 'image/webp'),
    ]);
    expect(r.accepted.map((a) => a.kind)).toEqual(['screenshot', 'email', 'text_file']);
    expect(r.rejected.map((x) => [x.name, x.reason])).toEqual([
      ['d.pdf', 'unsupported_type'],
      ['e.jpg', 'empty'],
      ['f.webp', 'too_big'],
    ]);
    expect(r.rejected[2]!.message).toMatch(/8 MB/);
  });
  it('counts across drops', () => {
    const r = checkFiles([f('x.txt', 5)], { text_file: LIMITS.textFiles.count });
    expect(r.rejected[0]!.reason).toBe('too_many');
  });
  it('limits pasted text', () => {
    expect(checkPaste('a'.repeat(LIMITS.pasteChars))).toBeNull();
    expect(checkPaste('a'.repeat(LIMITS.pasteChars + 1))!.reason).toBe('paste_too_long');
  });
});
