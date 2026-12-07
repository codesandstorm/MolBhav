import { describe, expect, it } from 'vitest';
import { analyse } from '@molbhav/analyser';
import { validateSet } from '@molbhav/explain';
import { quoteSentBefore, understand, type Thread } from '../src/index.ts';
import { amount, message } from './support.ts';

const t: Thread = {
  messages: [
    message('client', 'hi, what would this cost?', [], 'c0'),
    message('me', 'my price is 52,500', [amount(52500n)], 'm1'),
    message('client', 'too expensive, can you do 30k?', [amount(30000n)], 'c2'),
  ],
};

describe('understand', () => {
  it('reads the latest client message with the quote state, labelled ESTIMATE', () => {
    const { understanding: u, explanations } = understand(t);
    const a = analyse('too expensive, can you do 30k?', { quoteSent: true });
    expect(u).toEqual({
      messageId: 'c2',
      move: a.move,
      objection: a.objection,
      amount: 30000n,
      confidence: a.confidence,
      label: 'ESTIMATE',
      explanationId: 'analyser.move',
    });
    expect(validateSet(explanations)).toEqual([]);
  });

  it('derives quoteSent from whether I sent a price before that message', () => {
    expect(quoteSentBefore(t, 'c2')).toBe(true);
    expect(quoteSentBefore(t, 'c0')).toBeNull();
    const noPrice: Thread = {
      messages: [message('me', 'hello', [], 'a'), message('client', 'ok', [], 'b')],
    };
    expect(quoteSentBefore(noPrice, 'b')).toBe(false);
  });

  it('the explanation lists every rule that fired, the margin and the confirmed amount', () => {
    const { explanations } = understand(t);
    const e = explanations['analyser.move']!;
    const a = analyse('too expensive, can you do 30k?', { quoteSent: true });
    for (const ev of a.evidence)
      expect(e.inputs.some((i) => i.name.en === `Rule ${ev.rule}` && i.label === 'ESTIMATE')).toBe(
        true,
      );
    expect(e.inputs.find((i) => i.name.en.startsWith('Score margin'))!.value).toBe(
      a.confidence.toFixed(2),
    );
    const amt = e.inputs.find((i) => i.name.en.startsWith('Their amount'))!;
    expect(amt).toMatchObject({ value: '₹30,000', label: 'USER DECISION' });
    expect(e.counterfactuals).toHaveLength(1);
  });

  it('never copies the client text into the explanation', () => {
    const { explanations } = understand(t);
    const json = JSON.stringify(explanations);
    for (const phrase of ['too expensive', 'can you do', '30k']) expect(json).not.toContain(phrase);
  });

  it('with no client message, gives no move and an empty id', () => {
    const { understanding: u, explanations } = understand({ messages: [] });
    expect(u).toMatchObject({ messageId: '', move: null, amount: null, confidence: 0 });
    expect(validateSet(explanations)).toEqual([]);
  });
});
