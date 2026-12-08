import { describe, expect, it } from 'vitest';
import { validateSet } from '@molbhav/explain';
import { explainState, threadState, type Thread } from '../src/index.ts';
import { amount, message, threadOf } from './support.ts';

describe('threadState: offers', () => {
  it('builds offers only from confirmed rupee amounts, in message order', () => {
    const t: Thread = {
      messages: [
        message('me', 'my quote is 52,500', [amount(52500n)], 'a'),
        message('client', 'maybe 30k?', [amount(30000n, { confirmed: false })], 'b'),
        message('client', '$400?', [amount(400n, { currency: 'OTHER' })], 'c'),
        message('client', 'unreadable', [amount(null)], 'd'),
        message('client', 'not 30k, 35k', [amount(30000n), amount(35000n)], 'e'),
      ],
    };
    const s = threadState(t);
    expect(s.offers.map((o) => [o.messageId, o.by, o.rupees])).toEqual([
      ['a', 'me', 52500n],
      ['e', 'client', 35000n],
    ]);
    expect(s.gap).toBe(17500n);
    expect(s.latestClientMessageId).toBe('e');
    expect(s.explanationId).toBe('thread.state');
  });

  it('with no prices: trend none, no gap, no mover', () => {
    const s = threadState(threadOf(['client', null], ['me', null]));
    expect(s).toMatchObject({ trend: 'none', gap: null, lastMover: null, rounds: 0 });
    expect(s.latestClientMessageId).toBe('m0');
  });

  it('with one side priced: opening', () => {
    expect(threadState(threadOf(['me', 52500n])).trend).toBe('opening');
    expect(threadState(threadOf(['client', 30000n])).trend).toBe('opening');
  });

  it('both sides with one price each: still opening, one round once I answer their price', () => {
    const s = threadState(threadOf(['client', 30000n], ['me', 52500n]));
    expect(s).toMatchObject({ trend: 'opening', gap: 22500n, lastMover: 'me', rounds: 1 });
  });
});

describe('threadState: trend on hand-made threads', () => {
  it('converging: the gap shrinks', () => {
    const s = threadState(
      threadOf(['me', 52500n], ['client', 30000n], ['me', 49100n], ['client', 35000n]),
    );
    // gaps 22,500 → 19,100 → 14,100
    expect(s).toMatchObject({ trend: 'converging', gap: 14100n, lastMover: 'client', rounds: 1 });
  });

  it('stuck: neither side moves for two rounds', () => {
    const s = threadState(
      threadOf(['me', 52500n], ['client', 30000n], ['me', 52500n], ['client', 30000n]),
    );
    expect(s).toMatchObject({ trend: 'stuck', gap: 22500n, lastMover: 'client', rounds: 1 });
    // the mover is the last side to change its price, not the last to write
    expect(
      threadState(threadOf(['client', 30000n], ['me', 52500n], ['client', 30000n])),
    ).toMatchObject({ trend: 'stuck', lastMover: 'me' });
  });

  it('diverging: the gap grows', () => {
    const s = threadState(threadOf(['me', 52500n], ['client', 35000n], ['client', 30000n]));
    expect(s).toMatchObject({ trend: 'diverging', gap: 22500n, lastMover: 'client' });
  });

  it('agreed: their last offer meets or beats my last price', () => {
    expect(
      threadState(threadOf(['me', 52500n], ['client', 30000n], ['client', 52500n])).trend,
    ).toBe('agreed');
    expect(threadState(threadOf(['me', 45000n], ['client', 46000n])).trend).toBe('agreed');
  });

  it('a single repeated price keeps the trend of the change before it', () => {
    const s = threadState(
      threadOf(['me', 52500n], ['client', 30000n], ['client', 35000n], ['client', 35000n]),
    );
    expect(s.trend).toBe('converging');
  });

  it('counts rounds as client prices answered by mine', () => {
    const s = threadState(
      threadOf(
        ['me', 52500n],
        ['client', 30000n],
        ['client', 31000n],
        ['me', 49100n],
        ['client', 35000n],
        ['me', 47400n],
      ),
    );
    expect(s.rounds).toBe(2);
  });
});

describe('thread.state explanation', () => {
  it('is valid, holds no client text, and its counterfactual is computed', () => {
    const t = threadOf(
      ['me', 52500n, 'my price'],
      ['client', 30000n, 'secret client words'],
      ['me', 49100n],
    );
    const s = threadState(t);
    const set = explainState(t, s);
    expect(validateSet(set)).toEqual([]);
    const e = set['thread.state']!;
    expect(e.label).toBe('CALCULATION');
    expect(JSON.stringify(e)).not.toContain('secret client words');
    expect(e.counterfactuals[0]!.result).toBe('agreed');
    expect(e.result).toContain('₹19,100');
  });
});
