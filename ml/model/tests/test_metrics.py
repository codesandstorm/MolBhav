"""The Python metrics match hand-computed values and packages/gold/src/metrics.ts."""

import json
import math
import subprocess

import pytest

import metrics
from data import ROOT


def test_hand_values():
    gold = ["A", "A", "B", "B"]
    pred = ["A", "B", "B", "B"]
    assert metrics.accuracy(gold, pred) == 0.75
    # A: P 1, R 1/2, F1 2/3; B: P 2/3, R 1, F1 4/5
    assert math.isclose(metrics.macro_f1(gold, pred), (2 / 3 + 4 / 5) / 2)
    # po 3/4, pe = 1/2*1/4 + 1/2*3/4 = 1/2
    assert math.isclose(metrics.cohen_kappa(gold, pred), 0.5)
    assert metrics.cohen_kappa(["A", "A"], ["A", "A"]) is None
    assert math.isnan(metrics.accuracy([], []))


def test_too_few_to_score():
    gold = ["A"] * 10 + ["B"] * 9
    scores = {c.label: c for c in metrics.per_class(gold, gold)}
    assert not scores["A"].too_few and scores["B"].too_few


def test_quantile_type7():
    assert metrics.quantile([1.0, 2.0, 3.0, 4.0], 0.5) == 2.5
    assert metrics.quantile([0.0, 10.0], 0.025) == 0.25


def test_ship_rule():
    keep = metrics.PairedDelta(0.05, -0.01, 0.1, 2000, 42)
    zero = metrics.PairedDelta(0.05, 0.0, 0.1, 2000, 42)
    ship = metrics.PairedDelta(0.05, 0.001, 0.1, 2000, 42)
    assert metrics.ship_decision(keep) == "keep the rules; no demonstrated improvement"
    assert metrics.ship_decision(zero) == "keep the rules; no demonstrated improvement"
    assert metrics.ship_decision(ship).startswith("ship the model")


def test_identical_systems_never_ship():
    gold = ["A", "B", "C"] * 7
    d = metrics.paired_bootstrap(gold, gold, gold)
    assert d.delta == 0 and d.lo == 0 and not d.ships


TS = """
import { rng } from './packages/gold/src/rng.ts';
import * as m from './packages/gold/src/metrics.ts';
const [gold, model, base] = JSON.parse(process.argv[1]);
const r = rng(42);
const draws = Array.from({ length: 5 }, () => r());
const b = m.bootstrap(gold, model, m.macroF1);
const p = m.pairedBootstrap(gold, model, base, m.macroF1);
console.log(JSON.stringify({
  draws, idx: m.resampleIndices(7, 3, 42), f1: m.macroF1(gold, model),
  kappa: m.cohenKappa(gold, base), acc: m.accuracy(gold, model),
  boot: [b.point, b.lo, b.hi], paired: [p.delta, p.lo, p.hi, p.ships],
}));
"""


@pytest.fixture(scope="module")
def ts_values():
    gold = ["A", "B", "C", "A", "B", "C", "A", "A", "B", "C", "C", "B"]
    model = ["A", "B", "C", "A", "C", "C", "A", "B", "B", "C", "A", "B"]
    base = ["A", "A", "C", "B", "B", "C", "C", "A", "B", "A", "C", "C"]
    done = subprocess.run(
        ["node", "--input-type=module", "-e", TS, json.dumps([gold, model, base])],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    return (gold, model, base), json.loads(done.stdout)


def test_same_generator_as_typescript(ts_values):
    _, ts = ts_values
    r = metrics.rng(42)
    assert [r() for _ in range(5)] == ts["draws"]
    assert metrics.resample_indices(7, 3, 42) == ts["idx"]


def test_same_scores_as_typescript(ts_values):
    (gold, model, base), ts = ts_values
    assert math.isclose(metrics.macro_f1(gold, model), ts["f1"], abs_tol=1e-12)
    assert math.isclose(metrics.cohen_kappa(gold, base), ts["kappa"], abs_tol=1e-12)
    assert math.isclose(metrics.accuracy(gold, model), ts["acc"], abs_tol=1e-12)
    b = metrics.bootstrap(gold, model, metrics.macro_f1)
    for x, y in zip([b.point, b.lo, b.hi], ts["boot"]):
        assert math.isclose(x, y, abs_tol=1e-12)
    p = metrics.paired_bootstrap(gold, model, base)
    for x, y in zip([p.delta, p.lo, p.hi], ts["paired"][:3]):
        assert math.isclose(x, y, abs_tol=1e-12)
    assert p.ships == ts["paired"][3]
