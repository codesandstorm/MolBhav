/**
 * "Why this?" for a message reading (sprint T3): the set is valid, every number shown has an
 * explanation, only the five labels are used, the evidence shown is the analysis's own, and
 * explaining never changes the analysis.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LABELS, untraced, validateSet, type ExplanationSet } from '@molbhav/explain';
import { analyse, analysisNumbers, explainAnalysis, type DealState } from '../src/index.ts';

const texts = readFileSync(join(import.meta.dirname, 'fixtures', 'rules.fixture.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((l) => (JSON.parse(l) as { text: string }).text);

const words = fc.constantFrom(
  'ok',
  'but',
  'if',
  'agar',
  '45k',
  '₹',
  '1.5L',
  'hazaar',
  'tees',
  'too',
  'high',
  'kam',
  'karo',
  'budget',
  'advance',
  'deal',
  'not',
  'nahi',
  '?',
  'send',
  'invoice',
  'portfolio',
  'fiverr',
  'stretch',
  'to',
  'we',
  'can',
  '2',
  'pages',
  'Sounds',
  'good',
  'chalo',
  'de',
  'denge',
  'per',
  'hour',
  '%',
  'kitne',
  'din',
  'how',
  'much',
  'thanks',
  'urgent',
  '40-45k',
  'Rs',
  '30,000',
);
const textArb = fc
  .array(fc.oneof(words, fc.string({ maxLength: 6 })), { maxLength: 25 })
  .map((w) => w.join(' '));
const stateArb = fc.constantFrom<DealState>(
  { quoteSent: true },
  { quoteSent: false },
  { quoteSent: null },
);

const labelsOf = (s: ExplanationSet): string[] =>
  Object.values(s).flatMap((e) => [e.label, ...e.inputs.map((i) => i.label)]);
const json = (x: unknown) =>
  JSON.stringify(x, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));

const holds = (text: string, state: DealState) => {
  const a = analyse(text, state);
  const s = explainAnalysis(a, state.quoteSent);
  expect(validateSet(s)).toEqual([]);
  expect(untraced(s, analysisNumbers(a))).toEqual([]);
  for (const l of labelsOf(s)) expect(LABELS).toContain(l);
  for (const id of ['analyser.move', 'analyser.objection', 'analyser.amount'])
    expect(s[id]!.label).toBe('ESTIMATE');
};

describe('explainAnalysis: properties', () => {
  it.each(texts.map((t) => [t]))('fixture %j: valid, traced, five labels', (t) => {
    for (const q of [true, false, null]) holds(t, { quoteSent: q });
  });

  it('random text: valid, traced, five labels', () => {
    fc.assert(
      fc.property(textArb, stateArb, (t, st) => holds(t, st)),
      { seed: 7, numRuns: 400 },
    );
  });

  it('explaining never changes the analysis (deep-equal before and after)', () => {
    fc.assert(
      fc.property(textArb, stateArb, (t, st) => {
        const before = json(analyse(t, st));
        const a = analyse(t, st);
        explainAnalysis(a, st.quoteSent);
        analysisNumbers(a);
        expect(json(a)).toBe(before);
        expect(a).toEqual(analyse(t, st));
      }),
      { seed: 11, numRuns: 400 },
    );
  });

  it('the evidence shown is exactly the evidence for the move, with phrase and weight', () => {
    fc.assert(
      fc.property(textArb, stateArb, (t, st) => {
        const a = analyse(t, st);
        const m = explainAnalysis(a)['analyser.move']!;
        const facts = m.inputs.filter((i) => i.label === 'FACT');
        const forMove = a.evidence.filter((e) => e.supports === a.move);
        const cond =
          a.conditional === true ? a.evidence.filter((e) => e.supports === 'conditional') : [];
        expect(facts.map((i) => i.value)).toEqual([...forMove, ...cond].map((e) => `+${e.weight}`));
        [...forMove, ...cond].forEach((e, n) =>
          expect(facts[n]!.name.en).toContain(`"${e.phrase}"`),
        );
      }),
      { seed: 13, numRuns: 400 },
    );
  });

  it('the top score shown is the winning move, as analyse() ranks it', () => {
    fc.assert(
      fc.property(textArb, stateArb, (t, st) => {
        const a = analyse(t, st);
        const m = explainAnalysis(a)['analyser.move']!;
        if (a.move === null) {
          expect(m.result).toBe('no reading');
          return;
        }
        const top = m.inputs.find((i) => i.name.en.startsWith('Score for '))!;
        expect(top.name.en).toBe(`Score for ${a.move}`);
        expect(top.value).toBe(String(a.scores[a.move]));
        expect(m.result).toBe(`${a.move} (margin ${a.confidence.toFixed(2)})`);
      }),
      { seed: 17, numRuns: 400 },
    );
  });
});

describe('explainAnalysis: examples', () => {
  it('PUSHBACK: rules, weights, margin and what would change it', () => {
    const a = analyse('This is too high, please reduce it', { quoteSent: true });
    const m = explainAnalysis(a, true)['analyser.move']!;
    expect(a.move).toBe('PUSHBACK');
    expect(m.inputs.map((i) => i.name.en)).toEqual(
      expect.arrayContaining([
        'Rule too-high found "too high" (for PUSHBACK)',
        'Have you sent a quote?',
      ]),
    );
    expect(m.changers.map((c) => c.en).join(' ')).toContain('PRICE_POSITION');
  });

  it('a number without movement words: changer says movement would make it a CONCESSION', () => {
    const a = analyse('We can do 40k', { quoteSent: true });
    const m = explainAnalysis(a, true)['analyser.move']!;
    if (a.move === 'PRICE_POSITION')
      expect(m.changers.some((c) => c.en.includes('would make this a CONCESSION'))).toBe(true);
    const p = analyse('Our budget is ₹30,000', { quoteSent: true });
    expect(p.move).toBe('PRICE_POSITION');
    expect(
      explainAnalysis(p)['analyser.move']!.changers.some((c) =>
        c.en.includes('would make this a CONCESSION'),
      ),
    ).toBe(true);
  });

  it('the amount shows the words read and the exact rupees', () => {
    const a = analyse('Our budget is ₹30,000', { quoteSent: true });
    const am = explainAnalysis(a)['analyser.amount']!;
    expect(am.result).toBe('₹30,000');
    expect(am.inputs[0]!.value).toBe('"₹30,000"');
    expect(am.inputs[0]!.label).toBe('FACT');
    expect(analysisNumbers(a).find((n) => n.explanationId === 'analyser.amount')!.value).toBe(
      30000n,
    );
  });

  it('the objection names its rule', () => {
    const a = analyse('Our budget is tight, can you reduce?', { quoteSent: true });
    const o = explainAnalysis(a)['analyser.objection']!;
    expect(a.objection).toBe('BUDGET');
    expect(o.result).toBe(`BUDGET (margin ${a.objectionConfidence.toFixed(2)})`);
    expect(o.inputs.some((i) => i.name.en.startsWith('Rule budget found'))).toBe(true);
  });

  it('no evidence: no reading, and the user picks', () => {
    const s = explainAnalysis(analyse('asdf qwer zxcv'));
    expect(s['analyser.move']!.result).toBe('no reading');
    expect(s['analyser.objection']!.result).toBe('no objection found');
    expect(s['analyser.amount']!.result).toBe('no amount');
    expect(validateSet(s)).toEqual([]);
  });

  it('a low margin says the app will ask', () => {
    const a = analyse('Fine, we will pay 40k.');
    expect(a.confidence).toBe(0);
    const m = explainAnalysis(a)['analyser.move']!;
    expect(m.changers.some((c) => c.en.includes('asks you to pick'))).toBe(true);
  });

  it('Hinglish strings are Roman script', () => {
    const s = explainAnalysis(analyse('bahut zyada hai, kam karo', { quoteSent: true }));
    for (const e of Object.values(s))
      for (const b of [e.title, e.formula, e.plain, ...e.changers, ...e.inputs.map((i) => i.name)])
        expect(b.hi).not.toMatch(/[ऀ-ॿ]/);
  });
});
