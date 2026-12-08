# SYNTHETIC smoke-test set

**SYNTHETIC. Not gold, not real client messages, not for any claim.**

`messages.jsonl` holds 60 template-made rows (10 per move, 3 per move in the test split), and
`labels_alt.jsonl` holds a made-up second "rater" with seeded random flips, only so the kappa
code has something to run on. Both are written by `generate.py` (seed 42); re-running it writes
the same bytes. The first line of each file is a `{"SYNTHETIC": …}` banner that readers skip,
and every row has `"source": "synthetic"`.

What it is for: checking that the pipeline runs end to end (features, training, the rules
bridge, bootstrap, the ship rule, export) and producing the parity fixtures in `../export/`
that the TypeScript inference tests read.

What it is not for: any measurement. The templates were written next to the rules, so scores
here say nothing about the rules or the model. They are printed to the console by
`python ml/model/pipeline.py smoke` and must never be copied into a doc, report, PR body or
the claims register.
