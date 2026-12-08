import { describe, expect, it } from 'vitest';
import { analyse, explainAnalysis } from '@molbhav/analyser';
import { validateSet } from '@molbhav/explain';
import { explainUnderstanding, quoteSentBefore, understand, type Thread } from '../src/index.ts';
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
      explanationId: 'thread.understanding',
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

  it('reuses the analyser’s own set (T3) and adds thread.understanding on top', () => {
    const { explanations } = understand(t);
    const a = analyse('too expensive, can you do 30k?', { quoteSent: true });
    const own = explainAnalysis(a, true);
    for (const id of Object.keys(own)) expect(explanations[id]).toEqual(own[id]);
    const e = explanations['thread.understanding']!;
    expect(e.because).toEqual(['analyser.move', 'analyser.objection']);
    expect(e.inputs.find((i) => i.name.en.startsWith('Their amount'))).toMatchObject({
      value: '₹30,000',
      label: 'USER DECISION',
    });
    expect(e.inputs.find((i) => i.name.en.startsWith('Quote sent'))!.value).toBe('yes');
  });

  it('a move picked by hand is labelled USER DECISION in thread.understanding', () => {
    const { understanding } = understand(t);
    const manual = { ...understanding, move: 'ACCEPT' as const, label: 'USER DECISION' as const };
    const set = explainUnderstanding(t, manual);
    expect(set['thread.understanding']!.label).toBe('USER DECISION');
    expect(validateSet(set)).toEqual([]);
  });

  it('thread.understanding never copies the client text', () => {
    const { explanations } = understand(t);
    const json = JSON.stringify(explanations['thread.understanding']);
    for (const phrase of ['too expensive', 'can you do', '30k']) expect(json).not.toContain(phrase);
  });

  it('with no client message, gives no move and an empty id', () => {
    const { understanding: u, explanations } = understand({ messages: [] });
    expect(u).toMatchObject({ messageId: '', move: null, amount: null, confidence: 0 });
    expect(validateSet(explanations)).toEqual([]);
  });
});
