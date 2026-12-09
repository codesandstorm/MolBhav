# T5: the learned analyser (TF-IDF + logistic regression)

Gated track: nothing here is wired into the app or replaces the rules. The model replaces the
rule baseline only if the ship rule passes on the frozen gold test split
(docs/product/04_research_integrity.md §2.2).

## Files

| File | What |
|---|---|
| `features.py` | normalisation (NFKC, ASCII lower case, numbers → `0`, `₹` → `rs`, the Hinglish spelling variants the rules merge) and word 1-2-gram + in-word char 3-4-gram features |
| `model.py` | one TF-IDF (sublinear tf, smooth idf, l2) and two multinomial logistic regressions, move and objection (balanced class weights, C = 1, seed 42); rounding and the JSON export |
| `metrics.py` | port of `packages/gold/src/metrics.ts`: accuracy, macro-F1, per-class support with "too few to score" below 10, Cohen's kappa, 2,000-resample bootstrap (same mulberry32 resamples, seed 42), the paired bootstrap of Δ macro-F1, and the ship rule |
| `rules_predict.ts` | the rule baseline's labels from the real analyser, `node ml/model/rules_predict.ts` (JSON lines in and out) |
| `gate.py` | the hard gate in front of the real-data run |
| `data.py` | row loading and the bridge to `rules_predict.ts` |
| `pipeline.py` | the CLI: `smoke` and `real` |
| `synthetic/` | the SYNTHETIC smoke set and its generator (see its README) |
| `export/` | SYNTHETIC parity fixtures for `packages/analyser/test/model.test.ts` |
| `tests/` | pytest |
| `baselines.py` | baselines on the frozen silver split for the technical report (majority, rules, NB, linear SVM, word/char LR, MiniLM embeddings); gated like `silver`; writes aggregates only to `results/` |
| `results/` | committed aggregate baseline results (scores, sizes, timings, confusion matrices; no message text) |

## Running

```
pip install -r ml/model/requirements.txt
python ml/model/synthetic/generate.py     # only if the templates change
python ml/model/pipeline.py smoke         # SYNTHETIC: prints to the console, rewrites export/
python -m pytest ml/model/tests
```

CI does not run Python. The TypeScript inference tests (`npm test`) read the committed fixtures
in `export/`; after a change to `features.py` or `model.py`, re-run `smoke` and commit the new
fixtures with the matching TypeScript change.

## The real-data run (gated)

`python ml/model/pipeline.py real --i-have-owner-approval` refuses unless all of these hold:

1. the owner has said `npm run gold:validate` passes, and the flag is passed;
2. `ml/gold/eval/frozen.json` has a non-null `test_sha256` (`npm run gold:split` has run);
3. `ml/gold/data/splits/test.jsonl` exists and its sha256 matches it.

Nothing under `ml/gold/data/` is opened before 1 and 2 pass. The run trains on the train split
only, scores once on test, prints the report, and writes the weights to `out/` (git-ignored;
committing real weights is the owner's call). Rows need final (adjudicated) labels; the quote
context for the rules comes from the card (`ml/gold/cards/cards.jsonl`, `quote_sent`). Kappa
(author v1 vs LLM, and test-retest v1 vs v2) is printed when those label files exist.

## The silver-label run (owner decision 2026-12-08)

`python ml/model/pipeline.py silver --i-have-owner-approval [--gold-data DIR]` (`silver.py`):
it combines `silver/llm_pass1.jsonl` and `llm_pass2.jsonl` (agreement, else the guideline
tie-breaks, marked disputed), trains on train silver labels without any human-labelled
message, selects C and min_df on dev only, scores once on the frozen test split and on the
human labels, and applies the owner's two-part ship rule. Labels were produced by an LLM
annotator (two passes), with 32 messages labelled by a human; scores measure agreement with
the LLM annotator, not accuracy on real-world messages. Result: `ml/gold/eval/EVAL_REPORT.md` (the rules
stay).

## Conventions

- The rules return no move when they find no evidence (the user picks by hand); for scoring
  that counts as OTHER, and the report says how often it happened. No objection is NONE.
- Objection types are scored for the rules only unless every type has at least 10 test items
  (04 §2); the objection head's decision says "keep the rules" otherwise.
- Every result is stated as "on N self-authored test messages, directional", with its interval
  and per-class support. No score from this pipeline is written to any committed file.

## The weight JSON

`format: molbhav-tfidf-lr/1`: the sorted vocabulary, idf (6 significant digits), and per head
the classes, one row of coefficients per class and the intercepts, as integers over
`coef_scale` (10,000). The rounded model is the one evaluated and exported, so the TypeScript
(`packages/analyser/src/model/`) reproduces the scored probabilities; the parity test holds it
to 1e-9. A two-class head is stored as the equivalent softmax pair (±w/2).
