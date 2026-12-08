"""Evaluation metrics, a Python port of packages/gold/src/metrics.ts (04 §2.2).

Same conventions as the TypeScript: macro-F1 over the union of gold and predicted classes,
"too few to score" below 10 test items, 2,000 bootstrap resamples drawn with the same
mulberry32 generator and seed 42 (so the resamples are identical to the TypeScript ones),
type-7 percentile intervals, and a paired bootstrap of the difference on the same resamples.
tests/test_metrics.py checks the port against the TypeScript on the same inputs.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

MIN_SUPPORT = 10
RESAMPLES = 2000
SEED = 42
M32 = 0xFFFFFFFF


def rng(seed: int) -> Callable[[], float]:
    """mulberry32, bit-for-bit the same as packages/gold/src/rng.ts."""
    state = seed & M32

    def next_() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & M32
        t = state
        t = ((t ^ (t >> 15)) * (t | 1)) & M32
        t = (t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & M32)) & M32)) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return next_


def labels_of(gold: Sequence[str], pred: Sequence[str], order: Sequence[str] = ()) -> list[str]:
    out = [l for l in order if l in gold or l in pred]
    for x in [*gold, *pred]:
        if x not in out:
            out.append(x)
    return out


def _same_length(a: Sequence[object], b: Sequence[object]) -> None:
    if len(a) != len(b):
        raise ValueError(f"length mismatch: {len(a)} vs {len(b)}")


def accuracy(gold: Sequence[str], pred: Sequence[str]) -> float:
    _same_length(gold, pred)
    if not gold:
        return math.nan
    return sum(g == p for g, p in zip(gold, pred)) / len(gold)


@dataclass(frozen=True)
class ClassScore:
    label: str
    support: int
    precision: float
    recall: float
    f1: float
    too_few: bool


def per_class(gold: Sequence[str], pred: Sequence[str], order: Sequence[str] = ()) -> list[ClassScore]:
    out = []
    for label in labels_of(gold, pred, order):
        tp = fp = fn = 0
        for g, p in zip(gold, pred):
            if p == label and g == label:
                tp += 1
            elif p == label:
                fp += 1
            elif g == label:
                fn += 1
        precision = 0.0 if tp + fp == 0 else tp / (tp + fp)
        recall = 0.0 if tp + fn == 0 else tp / (tp + fn)
        f1 = 0.0 if precision + recall == 0 else 2 * precision * recall / (precision + recall)
        out.append(ClassScore(label, tp + fn, precision, recall, f1, tp + fn < MIN_SUPPORT))
    return out


def macro_f1(gold: Sequence[str], pred: Sequence[str]) -> float:
    _same_length(gold, pred)
    scores = per_class(gold, pred)
    if not scores:
        return math.nan
    return sum(c.f1 for c in scores) / len(scores)


def cohen_kappa(a: Sequence[str], b: Sequence[str]) -> float | None:
    """Cohen's kappa; None when undefined (both raters constant and equal) or with no items."""
    _same_length(a, b)
    n = len(a)
    if n == 0:
        return None
    po = sum(x == y for x, y in zip(a, b)) / n
    pe = sum((a.count(l) / n) * (b.count(l) / n) for l in labels_of(a, b))
    if pe == 1:
        return None
    return (po - pe) / (1 - pe)


def quantile(sorted_: Sequence[float], q: float) -> float:
    """Type-7 (linear interpolation) quantile of an already sorted sequence."""
    if not sorted_:
        return math.nan
    h = (len(sorted_) - 1) * q
    lo, hi = math.floor(h), math.ceil(h)
    return sorted_[lo] + (h - lo) * (sorted_[hi] - sorted_[lo])


def resample_indices(n: int, resamples: int = RESAMPLES, seed: int = SEED) -> list[list[int]]:
    r = rng(seed)
    return [[math.floor(r() * n) for _ in range(n)] for _ in range(resamples)]


Metric = Callable[[Sequence[str], Sequence[str]], float]


@dataclass(frozen=True)
class Interval:
    point: float
    lo: float
    hi: float
    resamples: int
    seed: int


def _finite_sorted(xs: list[float]) -> list[float]:
    return sorted(x for x in xs if math.isfinite(x))


def bootstrap(
    gold: Sequence[str],
    pred: Sequence[str],
    metric: Metric,
    resamples: int = RESAMPLES,
    seed: int = SEED,
) -> Interval:
    _same_length(gold, pred)
    vals = _finite_sorted(
        [
            metric([gold[i] for i in idx], [pred[i] for i in idx])
            for idx in resample_indices(len(gold), resamples, seed)
        ]
    )
    return Interval(metric(gold, pred), quantile(vals, 0.025), quantile(vals, 0.975), resamples, seed)


@dataclass(frozen=True)
class PairedDelta:
    delta: float
    lo: float
    hi: float
    resamples: int
    seed: int

    @property
    def ships(self) -> bool:
        return self.lo > 0


def paired_bootstrap(
    gold: Sequence[str],
    model: Sequence[str],
    baseline: Sequence[str],
    metric: Metric = macro_f1,
    resamples: int = RESAMPLES,
    seed: int = SEED,
) -> PairedDelta:
    """Delta = metric(model) - metric(baseline), both scored on the same resamples."""
    _same_length(gold, model)
    _same_length(gold, baseline)
    deltas = []
    for idx in resample_indices(len(gold), resamples, seed):
        g = [gold[i] for i in idx]
        deltas.append(metric(g, [model[i] for i in idx]) - metric(g, [baseline[i] for i in idx]))
    d = _finite_sorted(deltas)
    return PairedDelta(
        metric(gold, model) - metric(gold, baseline),
        quantile(d, 0.025),
        quantile(d, 0.975),
        resamples,
        seed,
    )


KEEP_RULES = "keep the rules; no demonstrated improvement"


def ship_decision(delta: PairedDelta) -> str:
    """04 §2.2: the model replaces the rules only if the lower 95% bound of Delta is above 0."""
    if delta.ships:
        return "ship the model: the lower bound of the 95% CI of Delta macro-F1 is above 0"
    return KEEP_RULES
