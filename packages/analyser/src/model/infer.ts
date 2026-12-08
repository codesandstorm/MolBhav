/**
 * Dependency-free inference for the learned analyser (T5): TF-IDF (sublinear tf, l2) and a
 * softmax over the exported logistic-regression weights (ml/model/model.py `export`).
 * Reproduces scikit-learn's predict_proba; model.test.ts checks agreement to 1e-9.
 *
 * Not wired into the app and does not replace the rules: the ship rule in ml/model/metrics.py
 * decides that, on the frozen test split (docs/product/04_research_integrity.md §2.2).
 */
import { counts } from './features.ts';

export const MODEL_FORMAT = 'molbhav-tfidf-lr/1';
/** how many n-grams the explanation returns by default */
export const TOP_N = 5;

export interface HeadWeights {
  classes: string[];
  /** one row per class, one fixed-point integer per vocabulary entry (value = int / coef_scale) */
  coef: number[][];
  intercept: number[];
}

/** The JSON written by ml/model/model.py `export`. */
export interface ModelWeights {
  format: string;
  banner: string;
  trained_on: string;
  coef_scale: number;
  vocabulary: string[];
  idf: number[];
  heads: Record<string, HeadWeights>;
}

export interface Contribution {
  /** the feature as stored: "w:" + word n-gram, or "c:" + in-word char n-gram */
  feature: string;
  kind: 'word' | 'char';
  /** the n-gram itself, without the prefix (char n-grams keep their word-boundary spaces) */
  ngram: string;
  /** this n-gram's share of the predicted class's logit: tf-idf value × coefficient */
  contribution: number;
}

export interface Prediction {
  label: string;
  /** the predicted class's probability */
  probability: number;
  /** every class's probability, in `classes` order */
  probabilities: { label: string; p: number }[];
  /** the n-grams that pushed hardest towards the predicted class, largest first (Why drawer data) */
  top: Contribution[];
}

interface Head {
  classes: string[];
  coef: Float64Array[];
  intercept: Float64Array;
}

export interface Model {
  readonly heads: readonly string[];
  readonly trainedOn: string;
  /** tf-idf vector: feature indices in ascending order and their values */
  vectorise(text: string): { indices: number[]; values: number[] };
  predict(head: string, text: string, topN?: number): Prediction;
}

const fail = (msg: string): never => {
  throw new Error(`model weights: ${msg}`);
};

/** Checks the weights' shape and builds the lookup tables. Throws on anything malformed. */
export const loadModel = (w: ModelWeights): Model => {
  if (w.format !== MODEL_FORMAT) fail(`format must be ${MODEL_FORMAT}`);
  if (!Number.isInteger(w.coef_scale) || w.coef_scale <= 0) fail('coef_scale must be > 0');
  const v = w.vocabulary.length;
  if (w.idf.length !== v) fail('idf and vocabulary differ in length');
  if (!w.idf.every((x) => Number.isFinite(x) && x > 0)) fail('idf must be positive');
  const index = new Map<string, number>();
  w.vocabulary.forEach((f, i) => {
    if (index.has(f)) fail(`duplicate feature ${JSON.stringify(f)}`);
    if (i > 0 && !(w.vocabulary[i - 1]! < f)) fail('vocabulary must be sorted');
    index.set(f, i);
  });
  const idf = Float64Array.from(w.idf);
  const heads = new Map<string, Head>();
  for (const [name, h] of Object.entries(w.heads)) {
    const k = h.classes.length;
    if (k < 2) fail(`${name}: needs at least two classes`);
    if (h.coef.length !== k || h.intercept.length !== k) fail(`${name}: one row per class`);
    const ints = [...h.coef.flat(), ...h.intercept];
    if (!ints.every((x) => Number.isInteger(x))) fail(`${name}: coefficients must be integers`);
    if (h.coef.some((row) => row.length !== v)) fail(`${name}: one coefficient per feature`);
    heads.set(name, {
      classes: [...h.classes],
      coef: h.coef.map((row) => Float64Array.from(row, (q) => q / w.coef_scale)),
      intercept: Float64Array.from(h.intercept, (q) => q / w.coef_scale),
    });
  }

  const vectorise = (text: string) => {
    const pairs: [number, number][] = [];
    for (const [f, c] of counts(text)) {
      const j = index.get(f);
      if (j !== undefined) pairs.push([j, (Math.log(c) + 1) * idf[j]!]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    let ss = 0;
    for (const [, x] of pairs) ss += x * x;
    const norm = Math.sqrt(ss);
    return {
      indices: pairs.map(([j]) => j),
      values: pairs.map(([, x]) => (norm > 0 ? x / norm : x)),
    };
  };

  const predict = (headName: string, text: string, topN = TOP_N): Prediction => {
    const h = heads.get(headName) ?? fail(`no head ${JSON.stringify(headName)}`);
    const { indices, values } = vectorise(text);
    const logits = h.classes.map((_, k) => {
      const row = h.coef[k]!;
      let z = 0;
      for (let t = 0; t < indices.length; t++) z += values[t]! * row[indices[t]!]!;
      return z + h.intercept[k]!;
    });
    const max = Math.max(...logits);
    const exps = logits.map((z) => Math.exp(z - max));
    const sum = exps.reduce((s, e) => s + e, 0);
    const probs = exps.map((e) => e / sum);
    let best = 0;
    for (let k = 1; k < probs.length; k++) if (probs[k]! > probs[best]!) best = k;
    const row = h.coef[best]!;
    const top = indices
      .map((j, t) => ({ feature: w.vocabulary[j]!, contribution: values[t]! * row[j]! }))
      .filter((c) => c.contribution > 0)
      .sort(
        (a, b) =>
          b.contribution - a.contribution ||
          (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0),
      )
      .slice(0, topN)
      .map((c): Contribution => ({
        ...c,
        kind: c.feature.startsWith('w:') ? 'word' : 'char',
        ngram: c.feature.slice(2),
      }));
    return {
      label: h.classes[best]!,
      probability: probs[best]!,
      probabilities: h.classes.map((label, k) => ({ label, p: probs[k]! })),
      top,
    };
  };

  return { heads: [...heads.keys()], trainedOn: w.trained_on, vectorise, predict };
};
