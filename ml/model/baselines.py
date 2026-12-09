"""Baselines on the frozen silver split, for the technical report (docs/report/TECHNICAL_REPORT.md).

Run (gated like pipeline.py; reads the git-ignored gold data, writes aggregates only):

    python ml/model/baselines.py --i-have-owner-approval --gold-data <dir> [--embed]

`<dir>` holds `splits/{train,dev,test}.jsonl`, `silver_labels.jsonl` and, one level up,
`labels_v1.jsonl` (the human labels). The test split's sha256 must match
ml/gold/eval/frozen.json. Every system is selected on dev only and scored once on test with the
same 2,000-resample bootstrap (mulberry32, seed 42) as the ship rule.

Labels were produced by an LLM annotator (two passes), with 32 messages labelled by a human;
scores measure agreement with the LLM annotator, not accuracy on real-world messages.

Without --embed it runs the scikit-learn baselines and writes
ml/results/baselines/baselines.json. With --embed it runs only the sentence-embedding baseline
(all-MiniLM-L6-v2 from the local Hugging Face cache, offline, CPU; needs `transformers` and
`torch`) and writes ml/results/baselines/baselines_embed.json. Output: scores, sizes, timings and
confusion matrices; never message text or per-message labels.
"""

from __future__ import annotations

import argparse
import json
import os
import pickle
import platform
import sys
import time
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import data  # noqa: E402
import gate  # noqa: E402
import metrics  # noqa: E402
import silver as slv  # noqa: E402

RESULTS = HERE.parent / "results" / "baselines"  # outside ml/model: no scores in committed files there
ORDER = {"move": slv.MOVES, "objection": slv.OBJECTIONS}
HEADS = ("move", "objection")


@dataclass(frozen=True)
class GoldPaths:
    root: Path

    @property
    def splits(self) -> Path:
        return self.root / "splits"


def load(root: Path):
    p = GoldPaths(root)
    silver = {r["message_id"]: r for r in data.read_jsonl(root / "silver_labels.jsonl")}
    human_path = root / "labels_v1.jsonl"
    if not human_path.is_file():
        human_path = root.parent / "labels_v1.jsonl"
    human = {r["message_id"]: r for r in data.read_jsonl(human_path)}
    train = slv.split_rows(p, "train", {i: r for i, r in silver.items() if i not in human})
    dev = slv.split_rows(p, "dev", silver)
    test = slv.split_rows(p, "test", silver)
    human_rows = [r for s in ("train", "dev", "test") for r in slv.split_rows(p, s, human)]
    return p, train, dev, test, human_rows


def confusion(gold: list[str], pred: list[str], order: list[str]) -> list[list[int]]:
    idx = {c: i for i, c in enumerate(order)}
    m = [[0] * len(order) for _ in order]
    for g, q in zip(gold, pred):
        m[idx[g]][idx[q]] += 1
    return m


def score_block(gold, pred, rules_pred, order) -> dict:
    b = metrics.bootstrap(gold, pred, metrics.macro_f1)
    d = metrics.paired_bootstrap(gold, pred, rules_pred, metrics.macro_f1)
    return {
        "macro_f1": b.point,
        "ci95": [b.lo, b.hi],
        "accuracy": metrics.accuracy(gold, pred),
        "delta_vs_rules": {"point": d.delta, "ci95": [d.lo, d.hi]},
        "per_class": {
            c.label: {"support": c.support, "f1": None if c.too_few else c.f1, "too_few": c.too_few}
            for c in metrics.per_class(gold, pred, order)
        },
        "confusion": {"order": order, "rows_gold_cols_pred": confusion(gold, pred, order)},
    }


def time_per_message(predict, texts: list[str], repeats: int = 5) -> float:
    """Median over repeats of (one-message-at-a-time predict over all texts) / len, in ms."""
    runs = []
    for _ in range(repeats):
        t0 = time.perf_counter()
        for t in texts:
            predict([t])
        runs.append((time.perf_counter() - t0) / len(texts) * 1000)
    return float(np.median(runs))


# ---------------------------------------------------------------- scikit-learn systems


def word_only(text: str) -> list[str]:
    import features

    return [f for f in features.analyzer(text) if f.startswith("w:")]


def char_only(text: str) -> list[str]:
    import features

    return [f for f in features.analyzer(text) if f.startswith("c:")]


def sk_systems():
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.naive_bayes import MultinomialNB
    from sklearn.pipeline import make_pipeline
    from sklearn.svm import LinearSVC

    import features

    seed = 42

    def tfidf(**kw):
        base = dict(sublinear_tf=True, smooth_idf=True, norm="l2", dtype=np.float64)
        base.update(kw)
        return TfidfVectorizer(**base)

    c_grid = [0.25, 0.5, 1.0, 2.0, 4.0, 8.0]
    return {
        "tfidf_lr (T5 features and LR, re-tuned per head on dev)": (
            [{"c": c, "min_df": m} for m in (1, 2) for c in c_grid],
            lambda h: make_pipeline(
                tfidf(analyzer=features.analyzer, min_df=h["min_df"]),
                LogisticRegression(C=h["c"], class_weight="balanced", max_iter=10000, random_state=seed),
            ),
        ),
        "tfidf_nb (same features, multinomial Naive Bayes)": (
            [{"alpha": a, "min_df": m} for m in (1, 2) for a in (0.01, 0.03, 0.1, 0.3, 1.0)],
            lambda h: make_pipeline(
                tfidf(analyzer=features.analyzer, min_df=h["min_df"]),
                MultinomialNB(alpha=h["alpha"]),
            ),
        ),
        "tfidf_svm (same features, linear SVM)": (
            [{"c": c, "min_df": m} for m in (1, 2) for c in c_grid],
            lambda h: make_pipeline(
                tfidf(analyzer=features.analyzer, min_df=h["min_df"]),
                LinearSVC(C=h["c"], class_weight="balanced", max_iter=20000, random_state=seed),
            ),
        ),
        "word_lr (word 1-2-grams only, LR)": (
            [{"c": c, "min_df": m} for m in (1, 2) for c in c_grid],
            lambda h: make_pipeline(
                tfidf(analyzer=word_only, min_df=h["min_df"]),
                LogisticRegression(C=h["c"], class_weight="balanced", max_iter=10000, random_state=seed),
            ),
        ),
        "char_lr (char 3-4-grams only, LR)": (
            [{"c": c, "min_df": m} for m in (1, 2) for c in c_grid],
            lambda h: make_pipeline(
                tfidf(analyzer=char_only, min_df=h["min_df"]),
                LogisticRegression(C=h["c"], class_weight="balanced", max_iter=10000, random_state=seed),
            ),
        ),
        "char_wb_lr (sklearn char_wb 2-5-grams on raw lower-cased text, LR)": (
            [{"c": c, "min_df": m} for m in (1, 2) for c in c_grid],
            lambda h: make_pipeline(
                tfidf(analyzer="char_wb", ngram_range=(2, 5), lowercase=True, min_df=h["min_df"]),
                LogisticRegression(C=h["c"], class_weight="balanced", max_iter=10000, random_state=seed),
            ),
        ),
    }


def param_count(pipe) -> dict:
    vec, clf = pipe.steps[0][1], pipe.steps[-1][1]
    n_feat = len(vec.vocabulary_)
    if hasattr(clf, "coef_"):
        k = clf.coef_.shape[0]
        params = int(clf.coef_.size + np.size(clf.intercept_))
    else:  # MultinomialNB: one log-probability per (class, feature) plus the class priors
        k = clf.feature_log_prob_.shape[0]
        params = int(clf.feature_log_prob_.size + clf.class_log_prior_.size)
    return {"features": n_feat, "classes": int(k), "parameters": params, "idf_values": n_feat}


def run_sklearn(train, dev, test, human_rows, rules_test, rules_human) -> dict:
    out = {}
    tx = [r.text for r in train]
    for name, (grid, build) in sk_systems().items():
        entry: dict = {}
        for head in HEADS:
            ytr = [getattr(r, head) for r in train]
            ydev = [getattr(r, head) for r in dev]
            tried = []
            for h in grid:
                m = build(h).fit(tx, ytr)
                tried.append((metrics.macro_f1(ydev, list(m.predict([r.text for r in dev]))), h))
            # ties: first in grid order (smaller min_df block first, then smaller C / alpha)
            best_f1 = max(t[0] for t in tried)
            best = next(h for f, h in tried if f == best_f1)
            t0 = time.perf_counter()
            m = build(best).fit(tx, ytr)
            train_s = time.perf_counter() - t0
            gold = [getattr(r, head) for r in test]
            pred = [str(x) for x in m.predict([r.text for r in test])]
            hum_gold = [getattr(r, head) for r in human_rows]
            hum_pred = [str(x) for x in m.predict([r.text for r in human_rows])]
            entry[head] = {
                "selected_on_dev": best,
                "dev_macro_f1": best_f1,
                "test": score_block(gold, pred, rules_test[head], ORDER[head]),
                "human32_macro_f1": metrics.macro_f1(hum_gold, hum_pred),
                "size": {**param_count(m), "pickle_bytes": len(pickle.dumps(m))},
                "train_seconds": train_s,
                "latency_ms_per_message": time_per_message(m.predict, [r.text for r in test]),
            }
        out[name] = entry
    return out


def main_model_stats(train, test=None, human_rows=None, rules_test=None) -> dict:
    """The exact T5 model as pipeline.py fits it (C=8, min_df=2), with its exported JSON size."""
    import tempfile

    import model as mdl

    tx = [r.text for r in train]
    t0 = time.perf_counter()
    m = mdl.fit(tx, {"move": [r.move for r in train], "objection": [r.objection for r in train]}, min_df=2, c=8.0)
    secs = time.perf_counter() - t0
    vocab = m.vectorizer.get_feature_names_out()
    heads = {}
    for head, lr in m.heads.items():
        heads[head] = {
            "classes": [str(c) for c in lr.classes_],
            "coef_shape": list(lr.coef_.shape),
            "parameters": int(lr.coef_.size + lr.intercept_.size),
            "solver": lr.solver,
            "C": lr.C,
            "class_weight": lr.class_weight,
            "penalty": "l2 (scikit-learn default)",
            "max_iter": lr.max_iter,
            "n_iter": [int(x) for x in np.ravel(lr.n_iter_)],
        }
    with tempfile.TemporaryDirectory() as d:
        size = mdl.write_json(Path(d) / "w.json", mdl.export(m, "report stats", "silver"))
    v = m.vectorizer
    scored = {}
    if test is not None:
        for head in HEADS:
            gold = [getattr(r, head) for r in test]
            pred = m.predict(head, [r.text for r in test])
            hum = [getattr(r, head) for r in human_rows]
            scored[head] = {
                "test": score_block(gold, pred, rules_test[head], ORDER[head]),
                "human32_macro_f1": metrics.macro_f1(hum, m.predict(head, [r.text for r in human_rows])),
                "size": {"parameters": heads[head]["parameters"], "features": len(vocab)},
                "latency_ms_per_message": time_per_message(lambda t, h=head: m.predict(h, t), [r.text for r in test]),
            }
    return {
        "scored": scored,
        "hyperparameters": {
            "word_ngrams": [1, 2],
            "char_ngrams_in_word": [3, 4],
            "min_df": v.min_df,
            "max_features": v.max_features,
            "sublinear_tf": v.sublinear_tf,
            "smooth_idf": v.smooth_idf,
            "norm": v.norm,
        },
        "vocabulary_size": len(vocab),
        "word_features": int(sum(1 for f in vocab if f.startswith("w:"))),
        "char_features": int(sum(1 for f in vocab if f.startswith("c:"))),
        "idf_values": len(vocab),
        "heads": heads,
        "total_parameters_both_heads": sum(h["parameters"] for h in heads.values()),
        "train_seconds_both_heads": secs,
        "export_json_bytes": size,
    }


# ---------------------------------------------------------------- sentence embeddings


def run_embed(train, dev, test, human_rows, rules_test) -> dict:
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
    import torch
    from sklearn.linear_model import LogisticRegression
    from transformers import AutoModel, AutoTokenizer

    name = "sentence-transformers/all-MiniLM-L6-v2"
    torch.manual_seed(42)
    torch.set_num_threads(1)
    tok = AutoTokenizer.from_pretrained(name)
    enc = AutoModel.from_pretrained(name).eval()
    n_params = int(sum(p.numel() for p in enc.parameters()))

    def embed(texts: list[str]) -> np.ndarray:
        with torch.no_grad():
            b = tok(texts, padding=True, truncation=True, max_length=128, return_tensors="pt")
            h = enc(**b).last_hidden_state
            mask = b["attention_mask"].unsqueeze(-1).float()
            v = (h * mask).sum(1) / mask.sum(1).clamp(min=1e-9)
            return torch.nn.functional.normalize(v, dim=1).numpy()

    t0 = time.perf_counter()
    xtr = embed([r.text for r in train])
    embed_train_s = time.perf_counter() - t0
    xdev, xte = embed([r.text for r in dev]), embed([r.text for r in test])
    xhu = embed([r.text for r in human_rows])
    out: dict = {
        "encoder": name,
        "encoder_parameters": n_params,
        "embedding_dim": int(xtr.shape[1]),
        "embed_train_seconds": embed_train_s,
    }
    for head in HEADS:
        ytr = [getattr(r, head) for r in train]
        ydev = [getattr(r, head) for r in dev]
        tried = []
        for c in [0.25, 0.5, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0]:
            lr = LogisticRegression(C=c, class_weight="balanced", max_iter=10000, random_state=42).fit(xtr, ytr)
            tried.append((metrics.macro_f1(ydev, list(lr.predict(xdev))), c))
        best_f1 = max(t[0] for t in tried)
        best_c = next(c for f, c in tried if f == best_f1)
        lr = LogisticRegression(C=best_c, class_weight="balanced", max_iter=10000, random_state=42).fit(xtr, ytr)
        gold = [getattr(r, head) for r in test]
        pred = [str(x) for x in lr.predict(xte)]
        hum = [getattr(r, head) for r in human_rows]
        out[head] = {
            "selected_on_dev": {"c": best_c},
            "dev_macro_f1": best_f1,
            "test": score_block(gold, pred, rules_test[head], ORDER[head]),
            "human32_macro_f1": metrics.macro_f1(hum, [str(x) for x in lr.predict(xhu)]),
            "size": {"head_parameters": int(lr.coef_.size + lr.intercept_.size), "encoder_parameters": n_params},
            "latency_ms_per_message": time_per_message(lambda t: lr.predict(embed(t)), [r.text for r in test]),
        }
    return out


# ---------------------------------------------------------------- main


def env() -> dict:
    import sklearn

    return {"python": platform.python_version(), "sklearn": sklearn.__version__, "numpy": np.__version__,
            "machine": platform.machine(), "processor": platform.processor(), "os": platform.platform()}


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(gate.APPROVAL_FLAG, dest="approved", action="store_true")
    ap.add_argument("--gold-data", type=Path, required=True)
    ap.add_argument("--embed", action="store_true")
    a = ap.parse_args(argv)
    try:
        sha = gate.check_gate(a.approved, data.FROZEN, a.gold_data / "splits" / "test.jsonl")
    except gate.GateError as e:
        print(str(e), file=sys.stderr)
        return 2
    _, train, dev, test, human_rows = load(a.gold_data)
    rules_t = data.rules_predict(test)
    rules_h = data.rules_predict(human_rows)
    rules_test = {h: [x[h] for x in rules_t] for h in HEADS}
    rules_human = {h: [x[h] for x in rules_h] for h in HEADS}
    report: dict = {
        "wording": slv.WORDING,
        "test_sha256": sha,
        "n": {"train": len(train), "dev": len(dev), "test": len(test), "human": len(human_rows)},
        "environment": env(),
    }
    RESULTS.mkdir(exist_ok=True)
    if a.embed:
        report["systems"] = {"minilm_lr (all-MiniLM-L6-v2 mean-pooled embeddings, LR)": run_embed(
            train, dev, test, human_rows, rules_test)}
        path = RESULTS / "baselines_embed.json"
    else:
        ytr = {h: [getattr(r, h) for r in train] for h in HEADS}
        systems: dict = {}
        for head in HEADS:
            gold = [getattr(r, head) for r in test]
            maj = Counter(ytr[head]).most_common(1)[0][0]
            hum = [getattr(r, head) for r in human_rows]
            systems.setdefault("majority (most frequent train class)", {})[head] = {
                "predicts": maj,
                "test": score_block(gold, [maj] * len(gold), rules_test[head], ORDER[head]),
                "human32_macro_f1": metrics.macro_f1(hum, [maj] * len(hum)),
                "size": {"parameters": 1},
            }
            systems.setdefault("rules (the shipped analyser)", {})[head] = {
                "test": score_block(gold, rules_test[head], rules_test[head], ORDER[head]),
                "human32_macro_f1": metrics.macro_f1(hum, rules_human[head]),
                "abstained_test": sum(1 for x in rules_t if x["abstained"]),
            }
        t5 = main_model_stats(train, test, human_rows, rules_test)
        systems["t5_model (as evaluated: C=8, min_df=2 chosen on dev move, rounded weights)"] = t5.pop("scored")
        systems.update(run_sklearn(train, dev, test, human_rows, rules_test, rules_human))
        report["systems"] = systems
        report["t5_model"] = t5
        report["distributions"] = {
            split: {h: dict(Counter(getattr(r, h) for r in rows)) for h in HEADS}
            for split, rows in (("train", train), ("dev", dev), ("test", test), ("human32", human_rows))
        }
        path = RESULTS / "baselines.json"
    path.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {path}")
    for name, s in report["systems"].items():
        mv = s["move"]["test"]
        print(f"{name}: move {mv['macro_f1']:.3f} [{mv['ci95'][0]:.3f}, {mv['ci95'][1]:.3f}]"
              f"  objection {s['objection']['test']['macro_f1']:.3f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
