/**
 * Stratified 60/20/20 split and freeze (docs/product/04_research_integrity.md §2 step 5).
 * Stratified on the blind pass-1 move label (labels v1), seed 42. The test file's sha256 is
 * recorded before any training; packages/gold/test/frozen.test.ts fails if it changes later.
 */
import { createHash } from 'node:crypto';
import { MOVES, type Move } from '@molbhav/analyser';
import { rng, shuffle } from './rng.ts';
import type { LabelRow, MessageRow } from './schema.ts';

export const SPLIT_SEED = 42;
export const SHARES = { train: 60, dev: 20, test: 20 } as const;
export type SplitName = keyof typeof SHARES;

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** Rows as written to the split files: the message as written, one JSON object per line. */
export const toJsonl = (rows: readonly MessageRow[]) =>
  rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');

export interface SplitResult {
  train: MessageRow[];
  dev: MessageRow[];
  test: MessageRow[];
  /** per split, per v1 move */
  counts: Record<SplitName, Record<Move, number>>;
}

/**
 * Within each move class: shuffle (seeded), then test = round(20%), dev = round(20%), the
 * rest train. Every message needs exactly one v1 label; rows come out sorted by id.
 */
export const stratifiedSplit = (
  messages: readonly MessageRow[],
  labels: readonly LabelRow[],
  seed = SPLIT_SEED,
): SplitResult => {
  const v1 = new Map<string, Move>();
  for (const l of labels) {
    if (l.version !== 'v1') continue;
    if (v1.has(l.message_id)) throw new Error(`two v1 labels for ${l.message_id}`);
    v1.set(l.message_id, l.move);
  }
  const unlabelled = messages.filter((m) => !v1.has(m.id)).map((m) => m.id);
  if (unlabelled.length)
    throw new Error(`label pass 1 is not finished: no v1 label for ${unlabelled.join(', ')}`);
  const r = rng(seed);
  const out: SplitResult = {
    train: [],
    dev: [],
    test: [],
    counts: {
      train: Object.fromEntries(MOVES.map((m) => [m, 0])) as Record<Move, number>,
      dev: Object.fromEntries(MOVES.map((m) => [m, 0])) as Record<Move, number>,
      test: Object.fromEntries(MOVES.map((m) => [m, 0])) as Record<Move, number>,
    },
  };
  for (const move of MOVES) {
    const group = shuffle(
      [...messages].filter((m) => v1.get(m.id) === move).sort((a, b) => a.id.localeCompare(b.id)),
      r,
    );
    const nTest = Math.round((group.length * SHARES.test) / 100);
    const nDev = Math.round((group.length * SHARES.dev) / 100);
    group.forEach((m, i) => {
      const s: SplitName = i < nTest ? 'test' : i < nTest + nDev ? 'dev' : 'train';
      out[s].push(m);
      out.counts[s][move]++;
    });
  }
  for (const s of ['train', 'dev', 'test'] as const)
    out[s].sort((a, b) => a.id.localeCompare(b.id));
  return out;
};

export interface Frozen {
  test_sha256: string;
  frozen_at: string;
  seed: number;
  guidelines_version: string;
  messages: number;
  counts: SplitResult['counts'];
}

/** The eval-report stub, written at freeze time, before any training. */
export const reportStub = (f: Frozen) => {
  const row = (s: SplitName) =>
    `| ${s} | ${MOVES.map((m) => f.counts[s][m]).join(' | ')} | ${MOVES.reduce((t, m) => t + f.counts[s][m], 0)} |`;
  const few = MOVES.filter((m) => f.counts.test[m] < 10);
  return `# Evaluation report (S4a / S4b)

**Status: test split frozen, no results yet.** Every result in this file will be stated as "on N self-authored test messages, directional", with its 95% bootstrap interval and per-class support [EVIDENCE: docs/product/04_research_integrity.md §2.2].

## Limitations (read first)
- One person wrote, labelled and designed the analyser: circularity is reduced (blind labelling, a frozen hashed test split, a disclosed LLM second annotator), not removed.
- Self-authored messages only. Nothing here measures accuracy on real client messages, other people's writing, or other Hinglish varieties.
- There is no human inter-annotator agreement: there is one human.
- The prompt cards, the guideline examples and the rule baseline were drafted with AI assistance; the gold messages themselves are written and labelled by the author.
- Objection types are scored for the rules only, labelled ESTIMATE, and reported as "too few to score" unless the test split has ≥ 10 items per type.

## Frozen test split
| Field | Value |
|---|---|
| test.jsonl sha256 | \`${f.test_sha256}\` |
| frozen at | ${f.frozen_at} |
| split seed | ${f.seed} (stratified on the blind pass-1 move, 60/20/20) |
| guidelines | ${f.guidelines_version} |
| messages | ${f.messages} |

The test split is never used for training or for tuning rules or thresholds; packages/gold/test/frozen.test.ts fails if test.jsonl changes.

| split | ${MOVES.join(' | ')} | total |
|---|${MOVES.map(() => '---:').join('|')}|---:|
${row('train')}
${row('dev')}
${row('test')}

${few.length ? `Too few to score on test (< 10): ${few.join(', ')}.` : 'Every learned class has at least 10 test items.'}

## Results
[GAP] Not run. The rule baseline is scored once, on the frozen test split, after any dev-only tuning.
`;
};

/**
 * Seeded 60/20/20 split without stratification, for the silver-label plan (owner decision,
 * 2026-12-08): only some messages have a human v1 label, and the split is frozen before the
 * LLM annotator labels the rest, so there is no move to stratify on yet. Sort by id, shuffle
 * with mulberry32(seed), then test = round(20%), dev = round(20%), the rest train.
 */
export const seededSplit = (messages: readonly MessageRow[], seed = SPLIT_SEED) => {
  const ids = new Set<string>();
  for (const m of messages) {
    if (ids.has(m.id)) throw new Error(`duplicate message id ${m.id}`);
    ids.add(m.id);
  }
  const group = shuffle(
    [...messages].sort((a, b) => a.id.localeCompare(b.id)),
    rng(seed),
  );
  const nTest = Math.round((group.length * SHARES.test) / 100);
  const nDev = Math.round((group.length * SHARES.dev) / 100);
  const byId = (a: MessageRow, b: MessageRow) => a.id.localeCompare(b.id);
  return {
    test: group.slice(0, nTest).sort(byId),
    dev: group.slice(nTest, nTest + nDev).sort(byId),
    train: group.slice(nTest + nDev).sort(byId),
  } satisfies Record<SplitName, MessageRow[]>;
};

export interface SeededFrozen {
  test_sha256: string;
  frozen_at: string;
  seed: number;
  method: 'seeded-unstratified';
  guidelines_version: string;
  messages: number;
  /** messages per split */
  sizes: Record<SplitName, number>;
  /** messages per split that carry a human (v1) label */
  human_labelled: Record<SplitName, number>;
}

/** The eval-report stub for the seeded split, written at freeze time, before any labelling. */
export const seededReportStub = (f: SeededFrozen) => `# Evaluation report (silver labels)

**Status: test split frozen before the LLM annotator labelled anything; no results yet.**

## Limitations (read first)
- Labels were produced by an LLM annotator (two passes), with ${f.human_labelled.train + f.human_labelled.dev + f.human_labelled.test} messages labelled by a human; scores measure agreement with the LLM annotator, not accuracy on real-world messages.
- The same model family wrote the silver labels and is evaluated against them.
- Self-authored messages only. Nothing here measures performance on real client messages, other people's writing, or other Hinglish varieties.
- The prompt cards, the guideline examples and the rule baseline were drafted with AI assistance; the gold messages themselves are written by the author.

## Frozen test split
| Field | Value |
|---|---|
| test.jsonl sha256 | \`${f.test_sha256}\` |
| frozen at | ${f.frozen_at} |
| split seed | ${f.seed} (seeded, not stratified: no move labels existed at freeze time; 60/20/20) |
| guidelines | ${f.guidelines_version} |
| messages | ${f.messages} |

| split | messages | of which human-labelled |
|---|---:|---:|
${(['train', 'dev', 'test'] as const).map((s) => `| ${s} | ${f.sizes[s]} | ${f.human_labelled[s]} |`).join('\n')}

The test split is never used for training or for tuning; packages/gold/test/frozen.test.ts fails if test.jsonl changes.

The blind labelling queue (\`packages/gold/src/tool-server.ts\`, \`LABEL_SEED\` 42) shuffles the same id-sorted messages with the same mulberry32 seed, so the first messages a human labels are the first messages of this test split. That is why the human-labelled messages fall in test: it follows from the shared seed, nobody chose them. They are never trained on.

## Results
[GAP] Not run.
`;
