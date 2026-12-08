/**
 * "Why this?" for the ladder (sprint T3): explanations are valid, cover every number on screen,
 * use only the five labels, show the engine's own results, compute their counterfactuals by
 * re-running the engine, and never change a number.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LABELS, chain, untraced, validateSet, type ExplanationSet } from '@molbhav/explain';
import {
  computeLadder,
  explainLadder,
  formatINR,
  ladderInputOf,
  ladderNumbers,
  type LadderInput,
  type LadderOk,
} from '../src/index.ts';
import { validInput } from './arbitraries.ts';

const RUNS = 400;

const ok = (x: LadderInput): LadderOk => {
  const r = computeLadder(x);
  if (!r.ok) throw new Error(`invalid fixture: ${r.error}`);
  return r;
};

/** every label in a set, results and inputs */
const labelsOf = (s: ExplanationSet): string[] =>
  Object.values(s).flatMap((e) => [e.label, ...e.inputs.map((i) => i.label)]);

// read only: the hand-verified file is locked and this suite never writes it
const HAND = JSON.parse(readFileSync(join(import.meta.dirname, 'hand_verified.json'), 'utf8')) as {
  id: string;
  input: LadderInput;
}[];

const HV01 = { u: 'fixed', eu: 'day', e: 7, K: 18, M: 90000, C: 3000, b: 0, t: 20, a: 15 };

describe('explainLadder: the 13 hand-verified inputs', () => {
  it('has 13 examples', () => expect(HAND).toHaveLength(13));
  for (const c of HAND) {
    it(`${c.id}: valid set, every number traced, five labels only`, () => {
      const r = computeLadder(c.input);
      if (!r.ok) return; // an error case shows no numbers, so there is nothing to explain
      const s = explainLadder(r);
      expect(validateSet(s)).toEqual([]);
      expect(untraced(s, ladderNumbers(r))).toEqual([]);
      for (const l of labelsOf(s)) expect(LABELS).toContain(l);
    });
  }
});

describe('explainLadder: properties on random valid inputs', () => {
  it('validateSet is empty, untraced is empty, labels are the five', () => {
    fc.assert(
      fc.property(validInput, (x) => {
        const r = ok(x);
        const s = explainLadder(r);
        expect(validateSet(s)).toEqual([]);
        expect(untraced(s, ladderNumbers(r))).toEqual([]);
        for (const l of labelsOf(s)) expect(LABELS).toContain(l);
      }),
      { numRuns: RUNS },
    );
  });

  it('explaining never changes the ladder (deep-equal before and after)', () => {
    fc.assert(
      fc.property(validInput, (x) => {
        const before = ok(x);
        const r = ok(x);
        explainLadder(r, { tSuggested: true, aSuggested: true });
        ladderNumbers(r);
        expect(r).toEqual(before);
      }),
      { numRuns: RUNS },
    );
  });

  it('each rung shows exactly the engine trace result', () => {
    fc.assert(
      fc.property(validInput, (x) => {
        const r = ok(x);
        const s = explainLadder(r);
        for (const id of ['floor', 'target', 'opening', 'room'])
          expect(s[`engine.${id}`]!.result).toBe(r.trace.find((t) => t.id === id)!.result);
      }),
      { numRuns: RUNS },
    );
  });

  it('ladderInputOf round-trips: re-running the engine on it gives the same ladder', () => {
    fc.assert(
      fc.property(validInput, (x) => {
        const r = ok(x);
        const again = ok(ladderInputOf(r.inputs));
        expect(again.floor).toBe(r.floor);
        expect(again.target).toBe(r.target);
        expect(again.opening).toBe(r.opening);
        expect(again.trace).toEqual(r.trace);
      }),
      { numRuns: RUNS },
    );
  });

  it('the floor chain walks inputs → formula → result down to user decisions', () => {
    fc.assert(
      fc.property(validInput, (x) => {
        const r = ok(x);
        const s = explainLadder(r);
        const c = chain(s, 'engine.opening');
        expect(c[0]!.id).toBe('engine.opening');
        expect(c.map((e) => e.id)).toContain('engine.floor');
        // the walk reaches the first step, whose inputs are all the user's own decisions
        const first = c.find((e) => e.id === 'engine.buffered' || e.id === 'engine.rate')!;
        expect(first.inputs.every((i) => i.label === 'USER DECISION')).toBe(true);
      }),
      { numRuns: RUNS },
    );
  });
});

describe('explainLadder: the 13 §3.6 illustration', () => {
  const r = ok(HV01);
  const s = explainLadder(r);

  it('has the intermediate steps and the four rungs', () => {
    expect(Object.keys(s).sort()).toEqual(
      [
        'engine.buffered',
        'engine.labour',
        'engine.total',
        'engine.floor',
        'engine.target',
        'engine.opening',
        'engine.room',
      ].sort(),
    );
    expect(s['engine.labour']!.result).toBe('₹35,000');
    expect(s['engine.floor']!.result).toBe('₹38,000');
    expect(s['engine.target']!.result).toBe('₹45,600');
    expect(s['engine.opening']!.result).toBe('₹52,500');
    expect(s['engine.room']!.result).toBe('13%');
  });

  it('user inputs are USER DECISION, results are CALCULATION', () => {
    const labour = s['engine.labour']!;
    expect(labour.label).toBe('CALCULATION');
    expect(labour.inputs.find((i) => i.value === '₹90,000')!.label).toBe('USER DECISION');
    expect(labour.inputs.find((i) => i.from === 'engine.buffered')!.label).toBe('CALCULATION');
  });

  it('a default margin can be shown as a RECOMMENDATION', () => {
    const t = explainLadder(r, { tSuggested: true })['engine.target']!;
    expect(t.inputs.find((i) => i.value === '20%')!.label).toBe('RECOMMENDATION');
    expect(s['engine.target']!.inputs.find((i) => i.value === '20%')!.label).toBe('USER DECISION');
  });

  it('every text is in English and Roman Hinglish (no Devanagari)', () => {
    for (const e of Object.values(s))
      for (const b of [
        e.title,
        e.formula,
        e.plain,
        ...e.changers,
        ...e.counterfactuals.map((c) => c.change),
      ]) {
        expect(b.en.trim()).not.toBe('');
        expect(b.hi.trim()).not.toBe('');
        expect(b.hi).not.toMatch(/[ऀ-ॿ]/);
      }
  });

  it('counterfactuals are the engine re-run with one input changed', () => {
    const f = s['engine.floor']!;
    const need = f.counterfactuals.find((c) => c.change.en.startsWith('If your monthly need'))!;
    // M + ₹9,000 (a tenth of ₹90,000, in whole thousands)
    expect(need.change.en).toContain('₹99,000');
    expect(need.result).toBe(`${formatINR(ok({ ...HV01, M: 99000 }).floor)} (+₹3,500)`);
    const days = f.counterfactuals.find((c) => c.change.en.startsWith('If this took 2 more days'))!;
    expect(days.result).toBe('₹48,000 (+₹10,000)');
    expect(ok({ ...HV01, e: 9 }).floor).toBe(48000n);
    const room = s['engine.room']!.counterfactuals.find((c) =>
      c.change.en.includes('opening room were 20%'),
    )!;
    expect(room.result).toBe(`${ok({ ...HV01, a: 20 }).concessionRoomPct}%`);
  });

  it('a counterfactual the engine rejects is left out, never estimated', () => {
    // month with e = K: one more day would exceed K (e_exceeds_K), so no "more days" line
    const m = ok({ u: 'month', eu: 'day', e: 20, K: 20, M: 80000, C: 0 });
    const f = explainLadder(m)['engine.floor']!;
    expect(computeLadder({ u: 'month', eu: 'day', e: 22, K: 20, M: 80000, C: 0 }).ok).toBe(false);
    expect(f.counterfactuals.some((c) => c.change.en.includes('more days'))).toBe(false);
    // K = 1: two fewer billable days is out of range
    const k1 = ok({ u: 'fixed', eu: 'day', e: 1, K: 1, M: 1000 });
    expect(
      explainLadder(k1)['engine.floor']!.counterfactuals.some((c) =>
        c.change.en.includes('bill only'),
      ),
    ).toBe(false);
  });

  it('changers name what would move the floor', () => {
    const ch = s['engine.floor']!.changers.map((c) => c.en).join(' ');
    for (const w of ['in a month', 'bill', 'buffer', 'costs', 'takes']) expect(ch).toContain(w);
  });
});

describe('explainLadder: other shapes', () => {
  it('an hourly rate with no total hours explains through engine.rate', () => {
    const r = ok({ u: 'hour', eu: 'hour', K: 120, M: 60000, b: 15 });
    const s = explainLadder(r);
    expect(s['engine.rate']).toBeDefined();
    expect(s['engine.buffered']).toBeUndefined();
    expect(s['engine.floor']!.because).toEqual(['engine.rate']);
    expect(validateSet(s)).toEqual([]);
  });

  it('an hourly ladder with total hours adds engine.per_hour', () => {
    const r = ok({ u: 'hour', eu: 'hour', e: 40, K: 120, M: 60000, C: 4000, b: 15 });
    const s = explainLadder(r);
    expect(s['engine.per_hour']!.result).toBe(r.trace.find((t) => t.id === 'per_hour')!.result);
    expect(s['engine.floor']!.result).toBe('₹680/hour');
  });

  it('a valid quote gets engine.quote with its position and difference', () => {
    const r = ok({ ...HV01, Q: 50000 });
    const s = explainLadder(r);
    expect(s['engine.quote']!.result).toBe('target to opening (+₹12,000)');
    expect(untraced(s, ladderNumbers(r))).toEqual([]);
    expect(ladderNumbers(r).map((n) => n.explanationId)).toContain('engine.quote');
  });

  it('no room: the room line says so in words', () => {
    const r = ok({ u: 'fixed', eu: 'day', e: 3, K: 22, M: 75000, C: 1200, b: 5, t: 0, a: 0 });
    const s = explainLadder(r);
    expect(s['engine.room']!.result).toBe('no room at this price');
    expect(s['engine.room']!.plain.en).toContain('No room at this price');
  });
});
