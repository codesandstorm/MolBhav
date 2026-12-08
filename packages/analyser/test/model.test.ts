/**
 * The TypeScript inference reproduces the Python pipeline (T5). Fixtures come from
 * `python ml/model/pipeline.py smoke`: SYNTHETIC weights trained on template-made rows (a
 * parity fixture, not a model) and, per case, the tokens, feature counts, scikit-learn
 * probabilities and top n-grams the TypeScript must reproduce.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  analyzer,
  counts,
  loadModel,
  normalise,
  tokens,
  VARIANT_GROUPS,
  type ModelWeights,
} from '../src/model/index.ts';

const EXPORT = join(import.meta.dirname, '..', '..', '..', 'ml', 'model', 'export');
const read = <T>(f: string) => JSON.parse(readFileSync(join(EXPORT, f), 'utf8')) as T;

interface HeadRef {
  proba: number[];
  label: string;
  top: { feature: string; contribution: number }[];
}
interface Case {
  text: string;
  normalised: string;
  counts: Record<string, number>;
  move: HeadRef;
  objection: HeadRef;
}

const weights = read<ModelWeights>('synthetic_weights.json');
const ref = read<{ banner: string; cases: Case[] }>('synthetic_reference.json');
const model = loadModel(weights);
const TOL = 1e-9;

describe('the parity fixtures', () => {
  it('are labelled SYNTHETIC and trained on the synthetic set', () => {
    expect(weights.banner.startsWith('SYNTHETIC')).toBe(true);
    expect(ref.banner.startsWith('SYNTHETIC')).toBe(true);
    expect(weights.trained_on).toBe('synthetic');
    expect(ref.cases.length).toBeGreaterThanOrEqual(20);
  });
});

describe('normalisation matches ml/model/features.py', () => {
  it.each(ref.cases.map((c) => [c.text, c] as const))('%j', (_, c) => {
    expect(normalise(c.text)).toBe(c.normalised);
    expect(Object.fromEntries([...counts(c.text)].sort(([a], [b]) => (a < b ? -1 : 1)))).toEqual(
      c.counts,
    );
  });

  it('merges the Hinglish spelling variants the rules treat as one word', () => {
    expect(normalise('Itna JYADA? nahin, KUM karo, thik hai')).toBe(
      'itna zyada nahi kam karo theek hai',
    );
    for (const [canonical, variants] of Object.entries(VARIANT_GROUPS))
      for (const v of variants) expect(tokens(v)).toEqual([canonical]);
  });

  it('turns every number into 0 and the rupee sign into rs', () => {
    expect(normalise('₹45,000 or 1.5L or 45k')).toBe('rs 0 or 0l or 0k');
  });

  it('builds word 1-2-grams and in-word char 3-4-grams', () => {
    expect(analyzer('ab cd')).toEqual([
      'w:ab',
      'w:cd',
      'w:ab cd',
      'c: ab',
      'c:ab ',
      'c: ab ',
      'c: cd',
      'c:cd ',
      'c: cd ',
    ]);
    expect(analyzer('')).toEqual([]);
  });
});

describe('inference reproduces scikit-learn', () => {
  it.each(ref.cases.map((c) => [c.text, c] as const))('%j', (_, c) => {
    for (const head of ['move', 'objection'] as const) {
      const p = model.predict(head, c.text);
      const want = c[head];
      expect(p.probabilities.map((x) => x.label)).toEqual(weights.heads[head]!.classes);
      p.probabilities.forEach((x, k) => expect(Math.abs(x.p - want.proba[k]!)).toBeLessThan(TOL));
      expect(p.label).toBe(want.label);
      expect(p.top.map((t) => t.feature)).toEqual(want.top.map((t) => t.feature));
      p.top.forEach((t, i) =>
        expect(Math.abs(t.contribution - want.top[i]!.contribution)).toBeLessThan(TOL),
      );
    }
  });

  it('gives the intercept-only softmax when no feature is known', () => {
    const h = weights.heads.move!;
    const z = h.intercept.map((q) => q / weights.coef_scale);
    const e = z.map((x) => Math.exp(x - Math.max(...z)));
    const s = e.reduce((a, b) => a + b, 0);
    const p = model.predict('move', 'zzzz qqqq');
    expect(model.vectorise('zzzz qqqq').indices).toEqual([]);
    p.probabilities.forEach((x, k) => expect(Math.abs(x.p - e[k]! / s)).toBeLessThan(TOL));
    expect(p.top).toEqual([]);
  });
});

describe('the explanation (Why drawer data)', () => {
  it('lists positive contributions to the predicted class, largest first, as data', () => {
    for (const c of ref.cases) {
      const p = model.predict('move', c.text, 3);
      expect(p.top.length).toBeLessThanOrEqual(3);
      for (let i = 1; i < p.top.length; i++)
        expect(p.top[i - 1]!.contribution).toBeGreaterThanOrEqual(p.top[i]!.contribution);
      for (const t of p.top) {
        expect(t.contribution).toBeGreaterThan(0);
        expect(t.kind).toBe(t.feature.startsWith('w:') ? 'word' : 'char');
        expect('w:c:'.includes(t.feature.slice(0, 2))).toBe(true);
        expect(t.ngram).toBe(t.feature.slice(2));
      }
    }
  });

  it('is deterministic', () => {
    const t = ref.cases[0]!.text;
    expect(model.predict('objection', t)).toEqual(model.predict('objection', t));
  });
});

describe('loadModel refuses malformed weights', () => {
  const clone = () => JSON.parse(JSON.stringify(weights)) as ModelWeights;
  it.each([
    ['a wrong format', (w: ModelWeights) => void (w.format = 'other/1')],
    ['a short idf', (w: ModelWeights) => void w.idf.pop()],
    ['an unsorted vocabulary', (w: ModelWeights) => void w.vocabulary.reverse()],
    ['a missing class row', (w: ModelWeights) => void w.heads.move!.coef.pop()],
    ['a fractional coefficient', (w: ModelWeights) => void (w.heads.move!.coef[0]![0] = 0.5)],
    ['a short coefficient row', (w: ModelWeights) => void w.heads.move!.coef[0]!.pop()],
  ])('%s', (_, mutate) => {
    const w = clone();
    mutate(w);
    expect(() => loadModel(w)).toThrow(/model weights/);
  });

  it('an unknown head', () => {
    expect(() => model.predict('nope', 'hi')).toThrow(/no head/);
  });
});

describe('not wired in', () => {
  it('the analyser entry point and the app do not import the model', () => {
    const root = join(import.meta.dirname, '..');
    const local = /['"]\.\/model\b/;
    expect(readFileSync(join(root, 'src', 'index.ts'), 'utf8')).not.toMatch(local);
    expect(readFileSync(join(root, 'src', 'serve.ts'), 'utf8')).not.toMatch(local);
    const app = join(root, '..', '..', 'apps', 'app', 'src');
    const files = readdirSync(app, { recursive: true, encoding: 'utf8' }).filter((f) =>
      /\.tsx?$/.test(f),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const f of files)
      expect(readFileSync(join(app, f), 'utf8'), f).not.toMatch(/analyser\/(?:src\/)?model/);
  });
});
