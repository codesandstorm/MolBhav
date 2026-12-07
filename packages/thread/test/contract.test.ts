// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { AllowedNumbers } from '@molbhav/planner';
import {
  amountsConfirmed,
  CLIENT_RESPONSES,
  floorSafe,
  safePrice,
  type FloorSafe,
  type PreparedReply,
  type SafePrice,
  type Thread,
  type ThreadMessage,
} from '../src/index.ts';

const msg = (over: Partial<ThreadMessage> = {}): ThreadMessage => ({
  id: 'm1',
  sender: 'client',
  senderGuess: { sender: 'client', confidence: 1, reason: 'paste_default' },
  text: 'can you do it for 30k?',
  at: null,
  source: 'paste',
  ocrConfidence: null,
  lowSpans: [],
  amounts: [
    {
      start: 18,
      end: 21,
      rupees: '30000',
      rupeesHigh: null,
      unit: null,
      currency: 'INR',
      confidence: 1,
      ocrLow: false,
      confirmed: false,
    },
  ],
  ...over,
});

const allowed: AllowedNumbers = {
  prices: [
    { rupees: 52500n, unit: 'fixed' },
    { rupees: 45600n, unit: 'fixed' },
    { rupees: 30000n, unit: 'fixed' },
  ],
  percents: [50n],
};
const FLOOR = 38000n;

describe('thread contract: the review gate', () => {
  it('stays shut until every readable amount is confirmed (USER DECISION)', () => {
    const t: Thread = { messages: [msg()] };
    expect(amountsConfirmed(t)).toBe(false);
    const ok = { messages: [msg({ amounts: [{ ...msg().amounts[0]!, confirmed: true }] })] };
    expect(amountsConfirmed(ok)).toBe(true);
  });

  it('is not blocked by an unreadable amount', () => {
    const t = { messages: [msg({ amounts: [{ ...msg().amounts[0]!, rupees: null }] })] };
    expect(amountsConfirmed(t)).toBe(true);
  });

  it('the tree covers four client responses in a fixed order', () => {
    expect([...CLIENT_RESPONSES]).toEqual([
      'accepts',
      'pushes_back',
      'counters_lower',
      'goes_silent',
    ]);
  });
});

describe('thread contract: no reply below the floor, no number outside AllowedNumbers', () => {
  it('floorSafe accepts the floor and above, and refuses anything below', () => {
    expect(floorSafe(FLOOR, FLOOR)).toBe(FLOOR);
    expect(floorSafe(45600n, FLOOR)).toBe(45600n);
    expect(floorSafe(FLOOR - 1n, FLOOR)).toBeNull();
  });

  it('safePrice needs both: at or above the floor, and allowed in that unit', () => {
    expect(safePrice(45600n, FLOOR, allowed, 'fixed')).toBe(45600n);
    expect(safePrice(45601n, FLOOR, allowed, 'fixed')).toBeNull(); // not allowed
    expect(safePrice(45600n, FLOOR, allowed, 'hour')).toBeNull(); // wrong unit
    // allowed (the client's own number, quoted back) but below the floor: not a reply price
    expect(safePrice(30000n, FLOOR, allowed, 'fixed')).toBeNull();
  });

  it('the types refuse a plain bigint (checked by npm run typecheck)', () => {
    const limit = floorSafe(FLOOR, FLOOR)!;
    const price = safePrice(52500n, FLOOR, allowed, 'fixed')!;
    const reply: PreparedReply = {
      kind: 'HOLD',
      price,
      condition: null,
      limit,
      allowed,
      explanationId: 'playbook.reply.HOLD',
    };
    expect(reply.price).toBe(52500n);

    // @ts-expect-error a raw bigint is not a FloorSafe limit
    const badLimit: FloorSafe = 1n;
    // @ts-expect-error a raw bigint is not a SafePrice
    const badPrice: SafePrice = 52500n;
    // @ts-expect-error a FloorSafe price has not been checked against AllowedNumbers
    const notAllowed: SafePrice = limit;
    expect([badLimit, badPrice, notAllowed]).toHaveLength(3);
  });

  it('no source file outside guards.ts casts to a brand', () => {
    const root = fileURLToPath(new URL('../../..', import.meta.url));
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (['node_modules', 'dist', '.astro', 'test-results', 'playwright-report'].includes(name))
          continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) files.push(p);
      }
    };
    for (const top of ['apps', 'packages']) walk(join(root, top));
    const offenders = files
      .map((f) => relative(root, f).replace(/\\/g, '/'))
      .filter((f) => !f.endsWith('packages/thread/src/guards.ts') && !f.includes('/test/'))
      .filter((f) =>
        /\bas\s+(FloorSafe|SafePrice)\b|<(FloorSafe|SafePrice)>/.test(
          readFileSync(join(root, f), 'utf8'),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
