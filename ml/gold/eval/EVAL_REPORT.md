# Evaluation report (silver labels)

**Status: test split frozen before the LLM annotator labelled anything; no results yet.**

## Limitations (read first)
- Labels were produced by an LLM annotator (two passes), with 32 messages labelled by a human; scores measure agreement with the LLM annotator, not accuracy on real-world messages.
- The same model family wrote the silver labels and is evaluated against them.
- Self-authored messages only. Nothing here measures performance on real client messages, other people's writing, or other Hinglish varieties.
- The prompt cards, the guideline examples and the rule baseline were drafted with AI assistance; the gold messages themselves are written by the author.

## Frozen test split
| Field | Value |
|---|---|
| test.jsonl sha256 | `d8a9720e0a184bb868044f737b9d279a0e5bce6d91aefbfc09bd693f8e3df37d` |
| frozen at | 2026-12-08T14:22:19.773Z |
| split seed | 42 (seeded, not stratified: no move labels existed at freeze time; 60/20/20) |
| guidelines | GUIDELINES.md v0.2 |
| messages | 300 |

| split | messages | of which human-labelled |
|---|---:|---:|
| train | 180 | 0 |
| dev | 60 | 0 |
| test | 60 | 32 |

The test split is never used for training or for tuning; packages/gold/test/frozen.test.ts fails if test.jsonl changes.

The blind labelling queue (`packages/gold/src/tool-server.ts`, `LABEL_SEED` 42) shuffles the same id-sorted messages with the same mulberry32 seed, so the first messages a human labels are the first messages of this test split. That is why the human-labelled messages fall in test: it follows from the shared seed, nobody chose them. They are never trained on.

## Results
[GAP] Not run.
