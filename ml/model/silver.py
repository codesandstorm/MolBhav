"""Silver labels: two LLM annotation passes combined, then train, select, evaluate once, decide.

Owner decision 2026-12-08: labels were produced by an LLM annotator (two passes), with 32
messages labelled by a human; scores measure agreement with the LLM annotator, not accuracy on
real-world messages. The same model family wrote the silver labels and is evaluated against
them, so agreement here can overstate how well either system reads real client messages.

Everything this module reads or writes per message lives in the git-ignored ml/gold/data/.
It prints aggregates only, never message text. The LLM rows carry `label_source`
(llm_pass1, llm_pass2, llm_silver), not `source`: under ml/gold/ a `source` field is reserved for
`self_authored` (packages/gold/test/gold-dir.test.ts).
"""

from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import data
import metrics
import model as mdl

MOVES = ["PRICE_POSITION", "PUSHBACK", "CONCESSION", "INFO_REQUEST", "ACCEPT", "OTHER"]
OBJECTIONS = ["NONE", "BUDGET", "SCOPE", "TIMELINE", "PAYMENT_TERMS", "TRUST", "COMPETITOR"]

# GUIDELINES.md v0.2 tie-break ladders: §1 (J1) for moves, §3 (J8) for objections. NONE is not
# on the J8 ladder; an objection that one pass names wins over NONE.
MOVE_LADDER = ["ACCEPT", "CONCESSION", "PRICE_POSITION", "PUSHBACK", "INFO_REQUEST", "OTHER"]
OBJECTION_LADDER = ["BUDGET", "COMPETITOR", "SCOPE", "TIMELINE", "PAYMENT_TERMS", "TRUST", "NONE"]

# Model selection grid, scored on dev only (move head macro-F1).
C_GRID = [0.25, 0.5, 1.0, 2.0, 4.0, 8.0]
MIN_DF_GRID = [1, 2]

WORDING = (
    "labels were produced by an LLM annotator (two passes), with 32 messages labelled by a human; "
    "scores measure agreement with the LLM annotator, not accuracy on real-world messages."
)


def _first(ladder: list[str], a: str, b: str) -> str:
    return a if ladder.index(a) <= ladder.index(b) else b


def combine(p1: dict, p2: dict) -> dict:
    """The silver label of one message: agreement of the two passes, else the guideline tie-breaks.

    A message is disputed when the passes disagree on move or objection. For CONCESSION, the
    conditional flag comes from the pass(es) that said CONCESSION; if both did and they differ,
    it is true (one pass found a §5.2 cue) and the message is disputed.
    """
    move = p1["move"] if p1["move"] == p2["move"] else _first(MOVE_LADDER, p1["move"], p2["move"])
    obj = (
        p1["objection"]
        if p1["objection"] == p2["objection"]
        else _first(OBJECTION_LADDER, p1["objection"], p2["objection"])
    )
    disputed_fields = [f for f in ("move", "objection") if p1[f] != p2[f]]
    conditional = None
    if move == "CONCESSION":
        flags = [p["conditional"] for p in (p1, p2) if p["move"] == "CONCESSION"]
        flags = [bool(f) for f in flags if f is not None]
        conditional = any(flags) if flags else None
        if len(set(flags)) > 1:
            disputed_fields.append("conditional")
    return {
        "message_id": p1["message_id"],
        "label_source": "llm_silver",
        "move": move,
        "objection": obj,
        "conditional": conditional,
        "disputed": bool(disputed_fields),
        "disputed_fields": disputed_fields,
    }


def _by_id(rows: list[dict]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for r in rows:
        if r["message_id"] in out:
            raise ValueError(f"duplicate label for {r['message_id']}")
        out[r["message_id"]] = r
    return out


def _kappa(a: dict[str, dict], b: dict[str, dict], field: str) -> tuple[int, float | None]:
    ids = sorted(set(a) & set(b))
    return len(ids), metrics.cohen_kappa([a[i][field] for i in ids], [b[i][field] for i in ids])


@dataclass(frozen=True)
class Paths:
    gold_data: Path

    @property
    def silver(self) -> Path:
        return self.gold_data / "silver"

    @property
    def splits(self) -> Path:
        return self.gold_data / "splits"

    @property
    def human(self) -> Path:
        return self.gold_data / "labels_v1.jsonl"


def build(p: Paths) -> dict:
    """Writes silver/silver_labels.jsonl and silver/disputed.jsonl; returns aggregates."""
    p1 = _by_id(data.read_jsonl(p.silver / "llm_pass1.jsonl"))
    p2 = _by_id(data.read_jsonl(p.silver / "llm_pass2.jsonl"))
    if set(p1) != set(p2):
        raise ValueError("the two passes do not cover the same messages")
    for name, rows, src in (("pass 1", p1, "llm_pass1"), ("pass 2", p2, "llm_pass2")):
        if any(r.get("label_source") != src for r in rows.values()):
            raise ValueError(f"{name}: a row without label_source={src}")
    human = _by_id(data.read_jsonl(p.human))
    silver = {i: combine(p1[i], p2[i]) for i in sorted(p1)}
    disputed = [
        {
            "message_id": i,
            "fields": s["disputed_fields"],
            "pass1": {k: p1[i][k] for k in ("move", "objection", "conditional")},
            "pass2": {k: p2[i][k] for k in ("move", "objection", "conditional")},
            "silver": {k: s[k] for k in ("move", "objection", "conditional")},
            "has_human_label": i in human,
        }
        for i, s in silver.items()
        if s["disputed"]
    ]
    _write_jsonl(p.silver / "silver_labels.jsonl", list(silver.values()))
    _write_jsonl(p.silver / "disputed.jsonl", disputed)
    split_of = {}
    for s in ("train", "dev", "test"):
        for m in data.read_jsonl(p.splits / f"{s}.jsonl"):
            split_of[m["id"]] = s
    agg: dict = {
        "messages": len(silver),
        "disputed": len(disputed),
        "disputed_move": sum(1 for d in disputed if "move" in d["fields"]),
        "disputed_objection": sum(1 for d in disputed if "objection" in d["fields"]),
        "disputed_conditional": sum(1 for d in disputed if "conditional" in d["fields"]),
        "silver_moves": dict(Counter(s["move"] for s in silver.values())),
        "silver_objections": dict(Counter(s["objection"] for s in silver.values())),
        "silver_moves_by_split": {
            sp: dict(Counter(s["move"] for i, s in silver.items() if split_of.get(i) == sp))
            for sp in ("train", "dev", "test")
        },
        "human_by_split": dict(Counter(split_of.get(i, "none") for i in human)),
        "kappa": {},
    }
    for field in ("move", "objection"):
        agg["kappa"][f"pass1_vs_pass2_{field}"] = _kappa(p1, p2, field)
        agg["kappa"][f"pass1_vs_human_{field}"] = _kappa(p1, human, field)
        agg["kappa"][f"pass2_vs_human_{field}"] = _kappa(p2, human, field)
        agg["kappa"][f"silver_vs_human_{field}"] = _kappa(silver, human, field)
    return agg


def _write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8", newline="\n")


def split_rows(p: Paths, split: str, labels: dict[str, dict]) -> list[data.Row]:
    """A frozen split's rows with the given labels (silver or human); rows without one are left out.

    The quote fact for the rules comes from the card's quote_sent only (as data.gold_rows does).
    """
    quote = {c["card_id"]: c["quote_sent"] for c in data.read_jsonl(data.CARDS)}
    out = []
    for m in data.read_jsonl(p.splits / f"{split}.jsonl"):
        if m.get("source") != "self_authored":
            raise ValueError(f"{m.get('id')}: not a self-authored gold row")
        lab = labels.get(m["id"])
        if lab is None:
            continue
        out.append(data.Row(m["id"], m["text"], quote.get(m["card_id"]), lab["move"], lab["objection"]))
    return out


def select(train: list[data.Row], dev: list[data.Row]) -> tuple[dict, list[dict]]:
    """Grid search on dev only; ties go to the smaller C, then the larger min_df."""
    tried = []
    for min_df in MIN_DF_GRID:
        for c in C_GRID:
            m = mdl.fit(
                [r.text for r in train],
                {"move": [r.move for r in train]},
                min_df=min_df,
                c=c,
            )
            f1 = metrics.macro_f1([r.move for r in dev], m.predict("move", [r.text for r in dev]))
            tried.append({"c": c, "min_df": min_df, "dev_move_macro_f1": f1})
    best = max(tried, key=lambda t: (t["dev_move_macro_f1"], -t["c"], t["min_df"]))
    return best, tried


def score(gold: list[str], model_pred: list[str], rules_pred: list[str], order: list[str]) -> dict:
    out: dict = {"n": len(gold)}
    for name, pred in (("model", model_pred), ("rules", rules_pred)):
        b = metrics.bootstrap(gold, pred, metrics.macro_f1)
        out[name] = {
            "macro_f1": b.point,
            "ci95": [b.lo, b.hi],
            "per_class": [
                {
                    "label": c.label,
                    "support": c.support,
                    "precision": None if c.too_few else c.precision,
                    "recall": None if c.too_few else c.recall,
                    "f1": None if c.too_few else c.f1,
                    "too_few": c.too_few,
                }
                for c in metrics.per_class(gold, pred, order)
            ],
        }
    d = metrics.paired_bootstrap(gold, model_pred, rules_pred, metrics.macro_f1)
    out["delta"] = {"point": d.delta, "ci95": [d.lo, d.hi], "resamples": d.resamples, "seed": d.seed}
    return out


def point_scores(gold: list[str], model_pred: list[str], rules_pred: list[str]) -> dict:
    return {
        "n": len(gold),
        "model_macro_f1": metrics.macro_f1(gold, model_pred),
        "rules_macro_f1": metrics.macro_f1(gold, rules_pred),
    }


def ship_rule(test_move: dict, human_move: dict) -> tuple[bool, str]:
    """Owner's two-part rule: (a) lower 95% bound of Delta macro-F1 on the silver test split > 0,
    and (b) the model is not worse than the rules on the 32 human-labelled messages."""
    a = test_move["delta"]["ci95"][0] > 0
    b = human_move["model_macro_f1"] >= human_move["rules_macro_f1"]
    if a and b:
        return True, "ship the model: (a) and (b) both hold"
    why = []
    if not a:
        why.append("(a) fails: the lower bound of the 95% CI of Delta macro-F1 is not above 0")
    if not b:
        why.append("(b) fails: the model is worse than the rules on the human-labelled messages")
    return False, "keep the rules; " + "; ".join(why)
