// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  splitChat,
  splitQuote,
  stripQuoteLines,
  stripSignature,
  waTime,
} from '../../src/extract/text.ts';

describe('quote stripping', () => {
  it('cuts at an "On … wrote:" header and returns the quoted message unquoted', () => {
    const q = splitQuote(
      'Fine, 50k works.\n\nOn Mon, 9 Mar 2026 at 18:40, Me <me@example.test> wrote:\n> My price is 60k.\n> Thanks',
    );
    expect(q.body).toBe('Fine, 50k works.');
    expect(q.header).toMatch(/^On Mon, 9 Mar 2026 .* wrote:$/);
    expect(q.quoted).toBe('My price is 60k.\nThanks');
  });
  it('handles a header that wraps onto two lines', () => {
    const q = splitQuote(
      'Ok\n\nOn Tue, 3 Mar 2026, Asha Rao\n<asha@client.example> wrote:\n> 40k?',
    );
    expect(q.body).toBe('Ok');
    expect(q.quoted).toBe('40k?');
  });
  it('cuts at a run of > lines with no header', () => {
    const q = splitQuote('Can do 45k.\n> earlier 50k\n> more');
    expect(q.body).toBe('Can do 45k.');
    expect(q.header).toBeNull();
  });
  it('cuts at an Outlook block and keeps its From line as the header', () => {
    const q = splitQuote(
      'Agreed.\n\n-----Original Message-----\nFrom: Asha <asha@client.example>\nSent: Monday\nSubject: Quote\n\nBudget is 30k',
    );
    expect(q.body).toBe('Agreed.');
    expect(q.header).toBe('From: Asha <asha@client.example>');
    expect(q.quoted).toBe('Budget is 30k');
  });
  it('removes forwarded-message headers but keeps the forwarded body', () => {
    const q = splitQuote(
      'See below\n---------- Forwarded message ---------\nFrom: X <x@y.example>\nDate: Mon\nSubject: Hi\n\nWe can pay 20k',
    );
    expect(q.body).toBe('See below\nWe can pay 20k');
    expect(q.quoted).toBeNull();
  });
  it('drops interleaved > lines', () => {
    expect(stripQuoteLines('a\n> b\nc')).toBe('a\nc');
  });
});

describe('signatures', () => {
  it('cuts at "-- "', () =>
    expect(stripSignature('Hi\n40k ok\n-- \nAsha\n98xxxx')).toBe('Hi\n40k ok'));
  it('cuts a sign-off with a short tail', () =>
    expect(stripSignature('Budget is 90k.\n\nRegards,\nAsha Rao\nMarketing Lead')).toBe(
      'Budget is 90k.',
    ));
  it('cuts mobile footers', () =>
    expect(stripSignature('Ok 25k\n\nSent from my iPhone')).toBe('Ok 25k'));
  it('keeps "thanks" when a long paragraph follows', () => {
    const t =
      'Thanks\nWe reviewed the full proposal with the team and the budget we have for this quarter is 80k only.';
    expect(stripSignature(t)).toBe(t);
  });
  it('keeps a message that is only a sign-off word', () =>
    expect(stripSignature('Thanks!')).toBe('Thanks!'));
});

describe('splitting pasted chats', () => {
  it('reads Android WhatsApp exports with time, and continuation lines', () => {
    const r = splitChat(
      '12/03/2026, 10:15 am - Neha: Hi\n12/03/2026, 1:05 pm - You: 1.8L\nsecond line',
    );
    expect(r).toEqual([
      { speaker: 'Neha', at: '2026-03-12T10:15:00', text: 'Hi' },
      { speaker: 'You', at: '2026-03-12T13:05:00', text: '1.8L\nsecond line' },
    ]);
  });
  it('reads iOS WhatsApp copies', () => {
    expect(splitChat('[3/4/26, 9:05:10 PM] Ravi: 40k final')[0]).toEqual({
      speaker: 'Ravi',
      at: '2026-04-03T21:05:10',
      text: '40k final',
    });
  });
  it('splits on speaker names when at least two lines have one', () => {
    const r = splitChat('Client: 50k?\nMe: 60k\nnot less');
    expect(r.map((m) => [m.speaker, m.text])).toEqual([
      ['Client', '50k?'],
      ['Me', '60k\nnot less'],
    ]);
  });
  it('does not take "Note:" or "Budget:" as speakers', () => {
    const r = splitChat('Budget: 50k\nNote: urgent');
    expect(r).toHaveLength(1);
    expect(r[0]!.speaker).toBeNull();
  });
  it('falls back to blank-line paragraphs', () => {
    expect(splitChat('Hi there\n\n> quoted\nCan you do 30k?').map((m) => m.text)).toEqual([
      'Hi there',
      'Can you do 30k?',
    ]);
  });
  it('rejects impossible times', () => {
    expect(waTime('31', '13', '2026', '10', '00', undefined, undefined)).toBeNull();
    expect(waTime('1', '1', '26', '12', '30', undefined, 'am')).toBe('2026-01-01T00:30:00');
  });
});
