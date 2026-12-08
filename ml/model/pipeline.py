"""T5 pipeline: train, evaluate against the rule baseline, apply the ship rule, export weights.

  python ml/model/pipeline.py smoke
      SYNTHETIC smoke test. Trains on ml/model/synthetic/, prints its numbers to the console
      only (never to a file), and rewrites the parity fixtures the TypeScript tests read:
      ml/model/export/synthetic_weights.json and synthetic_reference.json.

  python ml/model/pipeline.py real --i-have-owner-approval
      The frozen gold split. Refuses to run unless the gate in gate.py passes. Trains on the
      train split only (dev is kept for later tuning; test is never used for training or
      tuning), scores once on test, prints the report and writes the weights to
      ml/model/out/ (git-ignored: committing them is the owner's call).

  python ml/model/pipeline.py silver --i-have-owner-approval [--gold-data DIR]
      The silver-label plan (owner decision 2026-12-08): combines the two LLM annotation
      passes, trains on the train split's silver labels (never on a human-labelled message),
      picks C and min_df on dev only, scores once on the frozen test split against the rule
      baseline and on the human-labelled messages, and applies the owner's two-part ship rule.
      Labels were produced by an LLM annotator (two passes), with 32 messages labelled by a
      human; scores measure agreement with the LLM annotator, not accuracy on real-world
      messages. Aggregates go to the console and ml/model/out/silver_report.json.

Results are directional: state them as "on N self-authored test messages, directional", with
their intervals and per-class support (docs/product/04_research_integrity.md §2.2).
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

import data
import gate
import metrics
import model as mdl
import silver as slv

HERE = Path(__file__).resolve().parent
EXPORT = HERE / "export"
OUT = HERE / "out"

MOVES = ["PRICE_POSITION", "PUSHBACK", "CONCESSION", "INFO_REQUEST", "ACCEPT", "OTHER"]
OBJECTIONS = ["NONE", "BUDGET", "SCOPE", "TIMELINE", "PAYMENT_TERMS", "TRUST", "COMPETITOR"]
ORDER = {"move": MOVES, "objection": OBJECTIONS}

SYNTHETIC_BANNER = (
    "SYNTHETIC: trained on the template-made smoke set in ml/model/synthetic/. A parity fixture "
    "for the TypeScript inference only; not a model, not for the app, no claim."
)
# extra texts for the parity fixture: edge cases of the normaliser and an empty vector
PARITY_EXTRAS = [
    "",
    "   ",
    "‘Itna ZYAADA?’ ₹45,000 is too much \U0001f605",
    "Ｆｉｎａｌ rate kitni? 1.5L or 45k??",
    "nahin nai nhi nahee NAHI",
    "zzzz qqqq",
    "Can't do 2,50,000.00 -- max 2.1 lakh, pls",
]


def _fmt(x: float | None) -> str:
    return "undefined" if x is None else f"{x:.3f}"


def _table(gold: Sequence[str], pred: Sequence[str], order: Sequence[str]) -> list[str]:
    lines = []
    for c in metrics.per_class(gold, pred, order):
        score = (
            "too few to score"
            if c.too_few
            else f"P {c.precision:.3f}  R {c.recall:.3f}  F1 {c.f1:.3f}"
        )
        lines.append(f"    {c.label:<15} support {c.support:>3}  {score}")
    return lines


def evaluate(head: str, gold: list[str], model_pred: list[str], rules_pred: list[str]) -> list[str]:
    order = ORDER[head]
    out = [f"== {head} (n = {len(gold)} test items) =="]
    for name, pred in (("model", model_pred), ("rules", rules_pred)):
        acc = metrics.bootstrap(gold, pred, metrics.accuracy)
        f1 = metrics.bootstrap(gold, pred, metrics.macro_f1)
        out.append(
            f"  {name}: accuracy {acc.point:.3f} [{acc.lo:.3f}, {acc.hi:.3f}]  "
            f"macro-F1 {f1.point:.3f} [{f1.lo:.3f}, {f1.hi:.3f}]  "
            f"(95% bootstrap, {f1.resamples} resamples, seed {f1.seed})"
        )
        out.extend(_table(gold, pred, order))
    d = metrics.paired_bootstrap(gold, model_pred, rules_pred, metrics.macro_f1)
    out.append(
        f"  Delta macro-F1 (model - rules) {d.delta:+.3f}, 95% CI [{d.lo:+.3f}, {d.hi:+.3f}] "
        f"(paired, same {d.resamples} resamples, seed {d.seed})"
    )
    decision = metrics.ship_decision(d)
    if head == "objection" and decision != metrics.KEEP_RULES:
        few = [c.label for c in metrics.per_class(gold, gold, order) if c.too_few and c.label != "NONE"]
        if few:
            # 04 §2: objection types are scored for the rules only unless every type has >= 10 test items
            decision = f"{metrics.KEEP_RULES} (too few to score: {', '.join(few)})"
    out.append(f"  decision: {decision}")
    return out


def kappa_lines(name: str, a: dict[str, dict], b: dict[str, dict] | None) -> list[str]:
    if b is None:
        return [f"  {name}: no label file yet"]
    ids = sorted(set(a) & set(b))
    if not ids:
        return [f"  {name}: no messages in common"]
    return [
        f"  {name}: n = {len(ids)}, "
        + ", ".join(
            f"{field} kappa {_fmt(metrics.cohen_kappa([a[i][field] for i in ids], [b[i][field] for i in ids]))}"
            for field in ("move", "objection")
        )
    ]


def run(train: list[data.Row], test: list[data.Row]) -> tuple[mdl.Model, list[str]]:
    model = mdl.fit(
        [r.text for r in train],
        {"move": [r.move for r in train], "objection": [r.objection for r in train]},
    )
    rules = data.rules_predict(test)
    texts = [r.text for r in test]
    lines = []
    for head in ("move", "objection"):
        lines += evaluate(
            head,
            [getattr(r, head) for r in test],
            model.predict(head, texts),
            [x[head] for x in rules],
        )
    abstained = sum(1 for x in rules if x["abstained"])
    lines.append(f"  rules abstained (no move evidence, scored as OTHER) on {abstained} of {len(test)}")
    return model, lines


def smoke() -> int:
    split = data.synthetic_rows()
    model, lines = run(split["train"], split["test"])
    print("=" * 78)
    print("SYNTHETIC SMOKE TEST: template-made rows. These numbers are NOT results.")
    print("Never copy them into a doc, report, PR body or the claims register.")
    print("=" * 78)
    print("\n".join(lines))
    rows = {r.id: {"move": r.move, "objection": r.objection} for r in split["train"] + split["test"]}
    print("== agreement ==")
    print("\n".join(kappa_lines("synthetic rater vs synthetic alt rater", rows, data.synthetic_alt_labels())))
    weights = mdl.export(model, SYNTHETIC_BANNER, "synthetic")
    size = mdl.write_json(EXPORT / "synthetic_weights.json", weights)
    ref_texts = [r.text for r in split["test"]] + PARITY_EXTRAS
    ref_size = mdl.write_json(
        EXPORT / "synthetic_reference.json",
        {"banner": SYNTHETIC_BANNER, "cases": mdl.reference(model, ref_texts)},
    )
    print("== export ==")
    print(
        f"  synthetic_weights.json: {size} bytes ({len(weights['vocabulary'])} features); "
        f"synthetic_reference.json: {ref_size} bytes ({len(ref_texts)} cases)"
    )
    return 0


def real(approved: bool) -> int:
    try:
        sha = gate.check_gate(approved, data.FROZEN, data.SPLITS / "test.jsonl")
    except gate.GateError as e:
        print(str(e), file=sys.stderr)
        return 2
    train, test = data.gold_rows("train"), data.gold_rows("test")
    model, lines = run(train, test)
    print(f"Frozen test split verified: sha256 {sha}")
    print(f"Results on {len(test)} self-authored test messages, directional.")
    print("\n".join(lines))
    v1 = data.gold_label_file("v1") or {}
    print("== agreement ==")
    print("\n".join(kappa_lines("author (v1) vs LLM", v1, data.gold_label_file("llm"))))
    print("\n".join(kappa_lines("test-retest (v1 vs v2)", v1, data.gold_label_file("v2"))))
    weights = mdl.export(model, "Trained on the gold train split. Not shipped unless the ship rule says so.", "gold")
    size = mdl.write_json(OUT / "model_weights.json", weights)
    print(f"== export ==\n  {OUT / 'model_weights.json'}: {size} bytes ({len(weights['vocabulary'])} features)")
    return 0


def silver(approved: bool, gold_data: Path) -> int:
    p = slv.Paths(gold_data)
    try:
        sha = gate.check_gate(approved, data.FROZEN, p.splits / "test.jsonl")
    except gate.GateError as e:
        print(str(e), file=sys.stderr)
        return 2
    agg = slv.build(p)
    silver_labels = {r["message_id"]: r for r in data.read_jsonl(p.silver / "silver_labels.jsonl")}
    human = {r["message_id"]: r for r in data.read_jsonl(p.human)}
    train_labels = {i: r for i, r in silver_labels.items() if i not in human}
    train = slv.split_rows(p, "train", train_labels)
    dev = slv.split_rows(p, "dev", silver_labels)
    best, tried = slv.select(train, dev)
    model = mdl.fit(
        [r.text for r in train],
        {"move": [r.move for r in train], "objection": [r.objection for r in train]},
        min_df=best["min_df"],
        c=best["c"],
    )
    test = slv.split_rows(p, "test", silver_labels)
    human_rows = [r for s in ("train", "dev", "test") for r in slv.split_rows(p, s, human)]
    report: dict = {
        "wording": slv.WORDING,
        "test_sha256": sha,
        "annotation": agg,
        "selection": {"best": best, "tried": tried, "train_n": len(train), "dev_n": len(dev)},
    }
    for name, rows in (("silver_test", test), ("human", human_rows)):
        rules = data.rules_predict(rows)
        texts = [r.text for r in rows]
        report[name] = {"rules_abstained": sum(1 for x in rules if x["abstained"])}
        for head in ("move", "objection"):
            gold = [getattr(r, head) for r in rows]
            mp, rp = model.predict(head, texts), [x[head] for x in rules]
            report[name][head] = (
                slv.score(gold, mp, rp, ORDER[head])
                if name == "silver_test"
                else slv.point_scores(gold, mp, rp)
            )
    ships, decision = slv.ship_rule(report["silver_test"]["move"], report["human"]["move"])
    report["decision"] = {"ships": ships, "text": decision}
    if ships:
        weights = mdl.export(model, "Trained on silver labels (LLM annotator, two passes). " + slv.WORDING, "silver")
        report["export"] = {"bytes": mdl.write_json(OUT / "silver_weights.json", weights)}
    mdl.write_json(OUT / "silver_report.json", report)
    print(json.dumps(report, indent=1))
    return 0


def main(argv: list[str]) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("smoke", help="SYNTHETIC smoke test")
    r = sub.add_parser("real", help="the frozen gold split (gated)")
    r.add_argument(gate.APPROVAL_FLAG, dest="approved", action="store_true")
    sv = sub.add_parser("silver", help="the silver-label plan (gated)")
    sv.add_argument(gate.APPROVAL_FLAG, dest="approved", action="store_true")
    sv.add_argument("--gold-data", type=Path, default=data.GOLD_DATA)
    args = p.parse_args(argv)
    if args.cmd == "silver":
        return silver(args.approved, args.gold_data)
    return smoke() if args.cmd == "smoke" else real(args.approved)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
